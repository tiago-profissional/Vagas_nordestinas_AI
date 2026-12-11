import { NextResponse } from "next/server";

import {
  CompanyError,
  companyErrorResponse,
  createCompany,
  getCompanyView,
  readJsonBody,
  requireCompanyUser,
  updateCompany,
} from "../../lib/company";
import { validateCompanyInput } from "../../lib/company-rules";
import { portalApplyReady } from "../../lib/portal-apply";
import { consumeRateLimit, tooManyRequestsResponse } from "../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

/** Minha empresa, meu papel e os membros (o e-mail deles só o dono vê). */
export async function GET(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    // portal_apply_available: a migration da candidatura pelo portal foi aplicada (a tela mostra a opção).
    return NextResponse.json(
      { success: true, ...(await getCompanyView(user.id)), portal_apply_available: await portalApplyReady() },
      { headers: NO_STORE },
    );
  } catch (error) {
    return companyErrorResponse(error);
  }
}

/** Cria a empresa; quem cria vira o dono. Nomes repetidos são permitidos (empresas não se juntam pelo nome). */
export async function POST(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const input = validateCompanyInput(await readJsonBody(request));
    if (!input.ok) throw new CompanyError(input.message, 422);
    // O limite conta só tentativas válidas: recusar um corpo inválido não custa nada.
    const limit = consumeRateLimit(`company-create:${user.id}`, 5, 60 * 60 * 1000);
    if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
    await createCompany(user.id, input.value);
    return NextResponse.json({ success: true, ...(await getCompanyView(user.id)) }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}

/** Só o dono edita. Campos ausentes mantêm o valor atual. */
export async function PUT(request: Request) {
  try {
    const user = await requireCompanyUser(request);
    const body = await readJsonBody(request);
    await updateCompany(user.id, (current) => {
      const result = validateCompanyInput(body, current);
      if (!result.ok) throw new CompanyError(result.message, 422);
      return result.value;
    });
    return NextResponse.json({ success: true, ...(await getCompanyView(user.id)) }, { headers: NO_STORE });
  } catch (error) {
    return companyErrorResponse(error);
  }
}
