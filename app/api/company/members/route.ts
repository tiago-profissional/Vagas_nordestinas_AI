import { NextResponse } from "next/server";

import {
  addMember,
  companyErrorResponse,
  getCompanyView,
  readJsonBody,
  requireCompanyUser,
} from "../../../lib/company";
import { consumeRateLimit, tooManyRequestsResponse } from "../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** O dono adiciona uma conta que já existe e já é de recrutador. Sem e-mail de convite nesta versão. */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const limit = consumeRateLimit(`company-add-member:${user.id}`, 20, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    const { email } = await readJsonBody(request);
    const member = await addMember(user.id, email);
    return NextResponse.json(
      { success: true, member, ...(await getCompanyView(user.id)) },
      { status: 201, headers: NO_STORE },
    );
  } catch (error) {
    return companyErrorResponse(error);
  }
}
