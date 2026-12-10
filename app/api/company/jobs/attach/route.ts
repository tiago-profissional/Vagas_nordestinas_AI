import { NextResponse } from "next/server";

import {
  CompanyError,
  attachOwnJobs,
  companyErrorResponse,
  readJsonBody,
  requireCompanyUser,
} from "../../../../lib/company";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Corpo: { "ids": ["employer-1", ...] }. O dono passa vagas AVULSAS dele para a empresa.
 * O nome de empresa salvo em cada vaga não muda.
 */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const { ids } = await readJsonBody(request);
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200) {
      throw new CompanyError("Escolha de 1 a 200 vagas.", 422);
    }
    const parsed = new Set<number>();
    for (const value of ids) {
      const match = typeof value === "string" ? /^employer-(\d{1,10})$/.exec(value) : null;
      const id = match ? Number(match[1]) : 0;
      if (!id || id > 4_294_967_295) throw new CompanyError("Identificador de vaga inválido.", 422);
      parsed.add(id);
    }
    const attached = await attachOwnJobs(user.id, [...parsed]);
    return NextResponse.json({ success: true, attached }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
