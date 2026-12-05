import { NextResponse } from "next/server";

import {
  createJobReport,
  findUserReport,
  jobReportsErrorResponse,
  JobReportsError,
  countRecentReports,
  listUserReports,
  MAX_REPORTS_PER_HOUR,
  readJobReportInput,
  requireReportUser,
  toPublicJobReport,
} from "../../lib/job-reports";
import {
  consumeRateLimit,
  getClientIp,
  tooManyRequestsResponse,
} from "../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };
const HOUR_MS = 60 * 60 * 1000;

/**
 * GET ?job_source=mysql&job_id=mysql-12 -> o report do usuário para a vaga
 * (ou null). Sem parâmetros -> todos os reports do usuário.
 */
export async function GET(request: Request) {
  try {
    const user = await requireReportUser(request);
    const { searchParams } = new URL(request.url);
    const jobId = searchParams.get("job_id");
    const jobSource = searchParams.get("job_source");
    if (jobId !== null || jobSource !== null) {
      if (!jobId || !jobSource || jobId.length > 64 || jobSource.length > 32) {
        throw new JobReportsError("Vaga inválida.", 422);
      }
      const row = await findUserReport(user.id, jobSource, jobId);
      return NextResponse.json(
        { success: true, report: row ? toPublicJobReport(row) : null },
        { headers: NO_STORE },
      );
    }
    const rows = await listUserReports(user.id);
    return NextResponse.json(
      { success: true, reports: rows.map(toPublicJobReport) },
      { headers: NO_STORE },
    );
  } catch (error) {
    return jobReportsErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireReportUser(request);
    // Contra flood: tentativas (válidas ou não) por usuário e por IP.
    const userLimit = consumeRateLimit(`job-reports:user:${user.id}`, 30, HOUR_MS);
    if (!userLimit.allowed) return tooManyRequestsResponse(userLimit.retryAfterSeconds);
    const ipLimit = consumeRateLimit(`job-reports:ip:${getClientIp(request)}`, 60, HOUR_MS);
    if (!ipLimit.allowed) return tooManyRequestsResponse(ipLimit.retryAfterSeconds);

    const input = await readJobReportInput(request);
    // Regra do card: no máximo 10 reports criados por hora, contados no banco
    // (erros de formulário e reports repetidos não gastam a cota).
    const existing = await findUserReport(user.id, input.job_source, input.job_id);
    if (!existing && (await countRecentReports(user.id)) >= MAX_REPORTS_PER_HOUR) {
      return tooManyRequestsResponse(15 * 60);
    }
    const { row, created } = await createJobReport(user.id, input);
    if (!created) {
      return NextResponse.json(
        {
          message: "Você já reportou esta vaga. Acompanhe o andamento por aqui.",
          report: toPublicJobReport(row),
        },
        { status: 409, headers: NO_STORE },
      );
    }
    return NextResponse.json(
      { success: true, report: toPublicJobReport(row) },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    return jobReportsErrorResponse(error);
  }
}
