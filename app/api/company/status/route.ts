import { NextResponse } from "next/server";

import {
  CompanyError,
  companyErrorResponse,
  getCompanyView,
  readJsonBody,
  requireCompanyUser,
  setCompanyStatus,
} from "../../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Corpo: { "action": "deactivate" | "reactivate" }. Empresa Inativa some da busca com as vagas dela. */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const { action } = await readJsonBody(request);
    if (action !== "deactivate" && action !== "reactivate") {
      throw new CompanyError("Ação inválida. Use deactivate ou reactivate.", 422);
    }
    await setCompanyStatus(user.id, action);
    return NextResponse.json({ success: true, ...(await getCompanyView(user.id)) }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
