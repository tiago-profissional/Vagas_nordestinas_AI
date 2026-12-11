import mammoth from "mammoth";
import { NextResponse } from "next/server";

import { aiServiceReady, callAiService } from "../../lib/ai-service";
import { AuthConfigurationError, getSessionUser } from "../../lib/auth";
import {
  assertSafeZip,
  hasPdfMagic,
  hasZipMagic,
  MAX_CV_BODY_SIZE,
  MAX_CV_FILE_SIZE,
  readBodyWithLimit,
  UploadRejectedError,
  withTimeout,
} from "../../lib/cv-upload-guards";
import { allowsResumeAi } from "../../lib/consents";
import { consumeRateLimit } from "../../lib/rate-limit";

export const runtime = "nodejs";

const DAY_MS = 24 * 60 * 60 * 1000;
const USER_DAILY_LIMIT = Number(process.env.CV_UPLOADS_PER_USER_PER_DAY) || 10;
const GLOBAL_DAILY_LIMIT = Number(process.env.CV_UPLOADS_PER_DAY) || 500;
const MAX_RESUME_CHARS = 60_000;
const DOCX_EXTRACT_TIMEOUT_MS = 15_000;
const AI_TIMEOUT_MS = 60_000;


function jsonError(error: string, status: number, headers?: HeadersInit) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

type CVData = {
  name: string;
  email: string;
  phone: string;
  location: string;
  totalExperience: string;
  skills: string[];
  experience: {
    title: string;
    company: string;
    period: string;
    current: boolean;
  }[];
  aiAnalysis: {
    text: string;
    status: "success" | "warning";
  }[];
  score: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseCVData(value: unknown): CVData {
  if (!isRecord(value)) {
    throw new Error("O Gemini retornou uma resposta que não é um objeto JSON.");
  }

  const textFields = [
    "name",
    "email",
    "phone",
    "location",
    "totalExperience",
  ] as const;
  if (
    !textFields.every((field) => typeof value[field] === "string") ||
    !Array.isArray(value.skills) ||
    !Array.isArray(value.experience) ||
    !Array.isArray(value.aiAnalysis) ||
    typeof value.score !== "number" ||
    !Number.isFinite(value.score)
  ) {
    throw new Error("O Gemini retornou campos fora do formato esperado.");
  }

  const experience = value.experience.map((item) => {
    if (!isRecord(item)) {
      throw new Error("O Gemini retornou uma experiência em formato inválido.");
    }

    return {
      title: typeof item.title === "string" ? item.title : "Não informado",
      company: typeof item.company === "string" ? item.company : "Não informado",
      period: typeof item.period === "string" ? item.period : "Não informado",
      current: typeof item.current === "boolean" ? item.current : false,
    };
  });

  const aiAnalysis = value.aiAnalysis.map((item) => {
    if (!isRecord(item) || typeof item.text !== "string") {
      throw new Error("O Gemini retornou uma recomendação em formato inválido.");
    }

    return {
      text: item.text,
      status: item.status === "warning" ? "warning" as const : "success" as const,
    };
  });

  return {
    name: value.name as string,
    email: value.email as string,
    phone: value.phone as string,
    location: value.location as string,
    totalExperience: value.totalExperience as string,
    skills: value.skills.filter(
      (skill): skill is string => typeof skill === "string",
    ),
    experience,
    aiAnalysis,
    score: Math.max(0, Math.min(100, Math.round(value.score))),
  };
}

export async function POST(request: Request) {
  let stage = "autenticação";

  try {
    const user = await getSessionUser(request);
    if (!user) {
      return jsonError("Entre na sua conta para analisar o currículo.", 401);
    }

    stage = "autorização";
    if (!(await allowsResumeAi(user.id))) {
      return jsonError("Autorize o uso da IA em Alertas e Privacidade para analisar o currículo.", 403);
    }

    stage = "limite de uso";
    const perUser = consumeRateLimit(`cv:user:${user.id}`, USER_DAILY_LIMIT, DAY_MS);
    if (!perUser.allowed) {
      return jsonError(
        "Você atingiu o limite diário de análises de currículo. Tente novamente amanhã.",
        429,
        { "Retry-After": String(perUser.retryAfterSeconds) },
      );
    }
    const global = consumeRateLimit("cv:global", GLOBAL_DAILY_LIMIT, DAY_MS);
    if (!global.allowed) {
      return jsonError(
        "O serviço de análise está temporariamente indisponível. Tente mais tarde.",
        429,
        { "Retry-After": String(global.retryAfterSeconds) },
      );
    }

    stage = "recepção do arquivo";
    const body = await readBodyWithLimit(request, MAX_CV_BODY_SIZE);
    let formData: FormData;
    try {
      formData = await new Response(body, {
        headers: {
          "content-type": request.headers.get("content-type") ?? "",
        },
      }).formData();
    } catch {
      return jsonError("Envio inválido. Use o campo file.", 400);
    }
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return jsonError("Nenhum arquivo enviado.", 400);
    }

    const extension = file.name.split(".").pop()?.toLowerCase();
    if (extension !== "pdf" && extension !== "docx") {
      return jsonError("Formato inválido. Envie um arquivo PDF ou DOCX.", 400);
    }

    if (file.size === 0) {
      return jsonError("O arquivo enviado está vazio.", 400);
    }
    if (file.size > MAX_CV_FILE_SIZE) {
      return jsonError("O arquivo deve ter no máximo 5 MB.", 413);
    }

    stage = "preparação do arquivo";
    const bytes = Buffer.from(await file.arrayBuffer());
    let resumeText: string | null = null;
    let pdfBase64: string | null = null;

    // O conteúdo precisa corresponder à extensão (magic bytes).
    if (extension === "pdf") {
      if (!hasPdfMagic(bytes)) {
        return jsonError("O arquivo não é um PDF válido.", 400);
      }
      pdfBase64 = bytes.toString("base64");
    } else {
      if (!hasZipMagic(bytes)) {
        return jsonError("O arquivo não é um DOCX válido.", 400);
      }
      assertSafeZip(bytes);
      resumeText = (
        await withTimeout(
          mammoth.extractRawText({ buffer: bytes }),
          DOCX_EXTRACT_TIMEOUT_MS,
          "Não foi possível ler o DOCX a tempo.",
        )
      ).value;
      if (!resumeText.trim()) {
        return jsonError("Não foi encontrado texto extraível no currículo.", 422);
      }
      resumeText = resumeText.slice(0, MAX_RESUME_CHARS);
    }

    stage = "configuração do serviço de IA";
    if (!aiServiceReady()) {
      throw new AuthConfigurationError();
    }

    // O prompt e a chamada ao modelo ficam no serviço de IA (ai-service).
    stage = "análise do currículo pelo serviço de IA";
    const answer = await callAiService<{ data?: Record<string, unknown> }>(
      "/ai/resume/extract",
      pdfBase64 ? { pdf_base64: pdfBase64 } : { text: resumeText },
      AI_TIMEOUT_MS + 10_000,
    );
    if (!answer.ok) {
      throw new Error(`Serviço de IA: ${answer.code}`);
    }

    stage = "interpretação da resposta do serviço de IA";
    const cvData = parseCVData({ ...answer.data.data, score: answer.data.data?.score ?? 0 });

    return NextResponse.json(cvData, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof UploadRejectedError) {
      return jsonError(error.message, error.status);
    }
    // Detalhes só no log do servidor; o cliente recebe mensagem genérica.
    console.error(
      `Falha na etapa "${stage}" da rota /api/upload-cv:`,
      error instanceof Error
        ? `${error.name}: ${error.message.slice(0, 300)}`
        : "UNKNOWN",
    );
    return jsonError(
      "Não foi possível processar o currículo agora. Tente novamente.",
      error instanceof AuthConfigurationError ? 503 : 500,
    );
  }
}
