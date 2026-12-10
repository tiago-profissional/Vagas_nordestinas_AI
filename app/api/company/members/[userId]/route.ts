import { NextResponse } from "next/server";

import {
  CompanyError,
  companyErrorResponse,
  getCompanyView,
  removeMember,
  requireCompanyUser,
} from "../../../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type RouteContext = { params: Promise<{ userId: string }> };

/** O dono remove um recrutador. A pessoa perde o acesso às vagas da empresa na hora. */
export async function DELETE(request: Request, context: RouteContext) {
  try {
    const user = await requireCompanyUser(request);
    const { userId } = await context.params;
    const target = /^\d{1,10}$/.test(userId) ? Number(userId) : 0;
    if (!Number.isSafeInteger(target) || target < 1 || target > 2_147_483_647) {
      throw new CompanyError("Membro não encontrado.", 404);
    }
    await removeMember(user.id, target);
    return NextResponse.json({ success: true, ...(await getCompanyView(user.id)) }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
