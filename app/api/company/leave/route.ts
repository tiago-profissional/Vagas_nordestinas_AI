import { NextResponse } from "next/server";

import { companyErrorResponse, leaveCompany, requireCompanyUser } from "../../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Sai da empresa. O dono precisa transferir a titularidade antes. */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    await leaveCompany(user.id);
    return NextResponse.json({ success: true, company: null, role: null, members: [] }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
