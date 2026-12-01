import { NextResponse } from "next/server";

const SCRAPER_TIMEOUT_MS = 12_000;

export async function GET(request: Request) {
  const configuredUrl = process.env.GITHUB_SCRAPER_API_URL?.trim();
  if (!configuredUrl) {
    return NextResponse.json({ configured: false });
  }

  let scraperUrl: URL;
  try {
    scraperUrl = new URL(configuredUrl);
  } catch {
    return NextResponse.json(
      { error: "GITHUB_SCRAPER_API_URL não contém uma URL válida." },
      { status: 500 },
    );
  }

  if (
    !["http:", "https:"].includes(scraperUrl.protocol) ||
    scraperUrl.username ||
    scraperUrl.password
  ) {
    return NextResponse.json(
      { error: "GITHUB_SCRAPER_API_URL deve ser uma URL HTTP(S) sem credenciais." },
      { status: 500 },
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SCRAPER_TIMEOUT_MS);
  const abortFromRequest = () => controller.abort();

  if (request.signal.aborted) {
    controller.abort();
  } else {
    request.signal.addEventListener("abort", abortFromRequest, { once: true });
  }

  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    const token = process.env.GITHUB_SCRAPER_API_TOKEN?.trim();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(scraperUrl, {
      headers,
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      console.error(`Job scraper responded with HTTP ${response.status}.`);
      return NextResponse.json(
        { error: "A API configurada do job-scraper não respondeu corretamente." },
        { status: 502 },
      );
    }

    const payload: unknown = await response.json().catch(() => null);
    const jobs = Array.isArray(payload)
      ? payload
      : (payload as { jobs?: unknown } | null)?.jobs;

    if (!Array.isArray(jobs)) {
      return NextResponse.json(
        { error: "A API job-scraper retornou uma lista de vagas inválida." },
        { status: 502 },
      );
    }

    const jobId = new URL(request.url).searchParams.get("id");
    if (jobId !== null) {
      const job = jobs.find(
        (candidate) =>
          candidate &&
          typeof candidate === "object" &&
          "id" in candidate &&
          String(candidate.id) === jobId,
      );

      if (!job) {
        return NextResponse.json(
          { configured: true, error: "Vaga não encontrada na API job-scraper." },
          { status: 404 },
        );
      }

      return NextResponse.json({ configured: true, provider: "job-scraper", job });
    }

    return NextResponse.json({ configured: true, provider: "job-scraper", jobs });
  } catch (error) {
    const timedOut = controller.signal.aborted && !request.signal.aborted;
    if (timedOut) {
      return NextResponse.json(
        { error: "Tempo esgotado ao consultar a API job-scraper." },
        { status: 504 },
      );
    }
    if (request.signal.aborted) {
      return new Response(null, { status: 499 });
    }

    console.error("Job scraper proxy request failed.", error);
    return NextResponse.json(
      { error: "Não foi possível consultar a API configurada do job-scraper." },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeout);
    request.signal.removeEventListener("abort", abortFromRequest);
  }
}
