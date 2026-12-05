import { NextResponse, type NextRequest } from "next/server";

import { AUTH_SESSION_COOKIE, createSessionToken, getSessionUser, sessionCookieOptions } from "../../../../lib/auth";
import {
  buildAuthorizeUrl,
  createFlow,
  decideAccount,
  DEFAULT_NEXT_PATH,
  fetchIdentity,
  getProviderConfig,
  isProvider,
  OAUTH_FLOW_COOKIE,
  OAUTH_FLOW_MAX_AGE,
  OAuthError,
  openFlow,
  sealFlow,
  type ProviderConfig,
} from "../../../../lib/oauth";
import { createSocialUser, findAuthUserById, findLinkedUserId, isEmailTaken, linkAccount, listLinkedProviders } from "../../../../lib/oauth-accounts";
import { consumeRateLimit, getClientIp, tooManyRequestsResponse } from "../../../../lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ provider: string; step: string }> };

const flowCookie = (maxAge: number) => ({ ...sessionCookieOptions(), path: "/api/oauth", maxAge });

function redirectTo(config: ProviderConfig, path: string) {
  const response = NextResponse.redirect(new URL(path, config.appUrl), 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  return response;
}

function finish(config: ProviderConfig, path: string) {
  const response = redirectTo(config, path);
  response.cookies.set(OAUTH_FLOW_COOKIE, "", flowCookie(0));
  return response;
}

const fail = (config: ProviderConfig, reason: string, linking = false) =>
  finish(config, `${linking ? "/portal/profile" : "/portal/login"}?oauth=${reason}`);

async function start(request: NextRequest, config: ProviderConfig) {
  const query = request.nextUrl.searchParams;
  let linkUserId: number | null = null;
  if (query.get("link") === "1") {
    const user = await getSessionUser(request);
    if (!user) return redirectTo(config, "/portal/login?oauth=session");
    linkUserId = user.id;
  }
  const flow = createFlow(config.provider, query.get("next"), linkUserId);
  const response = NextResponse.redirect(buildAuthorizeUrl(config, flow), 303);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(OAUTH_FLOW_COOKIE, sealFlow(flow, process.env.AUTH_SESSION_SECRET!), flowCookie(OAUTH_FLOW_MAX_AGE));
  return response;
}

async function callback(request: NextRequest, config: ProviderConfig) {
  const query = request.nextUrl.searchParams;
  const flow = openFlow(
    request.cookies.get(OAUTH_FLOW_COOKIE)?.value,
    process.env.AUTH_SESSION_SECRET!,
    config.provider,
    query.get("state"),
  );
  // Sem o cookie desta tentativa nada é enviado ao provedor.
  if (!flow) return fail(config, "state");
  const linking = flow.linkUserId !== null;
  const code = query.get("code");
  if (query.get("error") || !code || code.length > 2048) return fail(config, "denied", linking);

  const identity = await fetchIdentity(config, code, flow.verifier);
  const session = linking ? await getSessionUser(request) : null;
  const decision = decideAccount({
    identity,
    linkUserId: flow.linkUserId,
    session: session ? { id: session.id, email: session.email } : null,
    linkedUserId: await findLinkedUserId(config.provider, identity.providerUserId),
    emailTaken: !linking && identity.emailVerified && (await isEmailTaken(identity.email)),
    sessionHasProvider: session ? (await listLinkedProviders(session.id)).includes(config.provider) : false,
  });
  if (decision.action === "reject") return fail(config, decision.reason, linking);
  if (decision.action === "link") {
    await linkAccount(decision.userId, config.provider, identity);
    return finish(config, "/portal/profile?oauth=linked");
  }

  const userId = decision.action === "create" ? await createSocialUser(config.provider, identity) : decision.userId;
  const user = await findAuthUserById(userId);
  if (!user) return fail(config, "account", linking);
  const staff = ["recruiter", "admin"].includes(String(user.role));
  const response = finish(config, staff && flow.next === DEFAULT_NEXT_PATH ? "/portal/dashboard" : flow.next);
  // Mesma sessão httpOnly (vn_next_session) do login com senha.
  response.cookies.set(AUTH_SESSION_COOKIE, createSessionToken(user), sessionCookieOptions());
  return response;
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { provider, step } = await context.params;
  const config = isProvider(provider) ? getProviderConfig(provider, process.env) : null;
  if (!config || (step !== "start" && step !== "callback")) {
    return NextResponse.json({ message: "Rota não encontrada." }, { status: 404 });
  }
  const limit = consumeRateLimit(`oauth-${step}:${getClientIp(request)}`, 20, 10 * 60 * 1000);
  if (!limit.allowed) return tooManyRequestsResponse(limit.retryAfterSeconds);
  try {
    return step === "start" ? await start(request, config) : await callback(request, config);
  } catch (error) {
    // Só um código curto no log: nunca segredo, código ou token.
    console.error("OAuth failed:", config.provider, error instanceof OAuthError ? error.message : error instanceof Error ? error.name : "UnknownError");
    return fail(config, "failed");
  }
}
