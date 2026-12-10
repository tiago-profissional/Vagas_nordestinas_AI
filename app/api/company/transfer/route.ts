import { NextResponse } from "next/server";

import {
  CompanyError,
  companyErrorResponse,
  getCompanyView,
  readJsonBody,
  requireCompanyUser,
  transferOwnership,
} from "../../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Corpo: { "user_id": n }. O dono passa a titularidade a um recrutador da empresa e vira recrutador. */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const { user_id: target } = await readJsonBody(request);
    if (typeof target !== "number" || !Number.isSafeInteger(target) || target < 1 || target > 2_147_483_647) {
      throw new CompanyError("Escolha um recrutador da sua empresa.", 422);
    }
    await transferOwnership(user.id, target);
    return NextResponse.json({ success: true, ...(await getCompanyView(user.id)) }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
