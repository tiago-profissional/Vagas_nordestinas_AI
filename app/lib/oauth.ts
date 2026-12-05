/**
 * Card #58: login social (Google e GitHub). Só liga se as variáveis do
 * provedor existirem. Sem imports do projeto, para ser testado em
 * scripts/tests/unit-58.mjs. Nunca registre client secret, código ou token.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const OAUTH_PROVIDERS = ["google", "github"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];
export const OAUTH_FLOW_COOKIE = "vn_oauth";
export const OAUTH_FLOW_MAX_AGE = 10 * 60;
export const DEFAULT_NEXT_PATH = "/portal/profile";

type Env = Record<string, string | undefined>;

export type ProviderConfig = { provider: OAuthProvider; clientId: string; clientSecret: string; redirectUri: string; appUrl: string };

export function isProvider(value: string): value is OAuthProvider {
  return (OAUTH_PROVIDERS as readonly string[]).includes(value);
}

export function getAppUrl(env: Env) {
  try {
    const url = new URL(env.APP_URL?.trim() || "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

/** null = provedor desligado (falta variável): sem botão e sem rota. */
export function getProviderConfig(provider: OAuthProvider, env: Env): ProviderConfig | null {
  const prefix = provider.toUpperCase();
  const clientId = env[`${prefix}_CLIENT_ID`]?.trim();
  const clientSecret = env[`${prefix}_CLIENT_SECRET`]?.trim();
  const appUrl = getAppUrl(env);
  const sessionSecret = env.AUTH_SESSION_SECRET || "";
  if (!clientId || !clientSecret || !appUrl || sessionSecret.length < 32) return null;
  return { provider, clientId, clientSecret, appUrl, redirectUri: `${appUrl}/api/oauth/${provider}/callback` };
}

/** Só caminhos internos do portal; qualquer outra coisa cai no padrão. */
export function safeNextPath(value: unknown) {
  if (typeof value !== "string" || value.length > 300) return DEFAULT_NEXT_PATH;
  if (!/^\/portal(\/[A-Za-z0-9_-]+)*\/?(\?[A-Za-z0-9_=&.%+-]*)?$/.test(value)) return DEFAULT_NEXT_PATH;
  return value;
}

export type OAuthFlow = {
  provider: OAuthProvider;
  state: string;
  verifier: string;
  next: string;
  linkUserId: number | null;
  exp: number;
};

export function createFlow(provider: OAuthProvider, next: unknown, linkUserId: number | null, now = Date.now()): OAuthFlow {
  return {
    provider,
    state: randomBytes(32).toString("base64url"),
    verifier: randomBytes(48).toString("base64url"),
    next: safeNextPath(next),
    linkUserId,
    exp: Math.floor(now / 1000) + OAUTH_FLOW_MAX_AGE,
  };
}

function sign(payload: string, secret: string) {
  return createHmac("sha256", secret).update(`oauth-flow:${payload}`).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function sealFlow(flow: OAuthFlow, secret: string) {
  const payload = Buffer.from(JSON.stringify(flow)).toString("base64url");
  return `${payload}.${sign(payload, secret)}`;
}

/** Confere assinatura, validade, provedor e o state devolvido (anti-CSRF). */
export function openFlow(cookie: string | undefined, secret: string, provider: OAuthProvider, state: string | null, now = Date.now()): OAuthFlow | null {
  const [payload, signature, extra] = (cookie ?? "").split(".");
  if (!payload || !signature || extra || !state || !safeEqual(signature, sign(payload, secret))) return null;
  try {
    const flow = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as OAuthFlow;
    if (flow.provider !== provider || !(flow.exp * 1000 > now) || !safeEqual(flow.state, state)) return null;
    return { ...flow, next: safeNextPath(flow.next) };
  } catch {
    return null;
  }
}

const ENDPOINTS = {
  google: {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    scope: "openid email profile",
  },
  github: {
    authorize: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    scope: "read:user user:email",
  },
} as const;

export function buildAuthorizeUrl(config: ProviderConfig, flow: OAuthFlow) {
  const url = new URL(ENDPOINTS[config.provider].authorize);
  url.search = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    response_type: "code",
    scope: ENDPOINTS[config.provider].scope,
    state: flow.state,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

export type OAuthIdentity = { providerUserId: string; email: string; emailVerified: boolean; name: string };

export class OAuthError extends Error {}

type Json = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

async function readJson(response: Response): Promise<unknown> {
  if (!response.ok) throw new OAuthError(`provider_status_${response.status}`);
  return response.json();
}

/** Troca o código por token (com PKCE) e lê a identidade no provedor. */
export async function fetchIdentity(config: ProviderConfig, code: string, verifier: string, fetchImpl: typeof fetch = fetch): Promise<OAuthIdentity> {
  const signal = AbortSignal.timeout(10_000);
  const token = (await readJson(await fetchImpl(ENDPOINTS[config.provider].token, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret,
      code,
      code_verifier: verifier,
      redirect_uri: config.redirectUri,
      grant_type: "authorization_code",
    }).toString(),
    signal,
  }))) as Json;
  const accessToken = text(token.access_token);
  if (!accessToken) throw new OAuthError("no_access_token");
  const get = async (url: string) => readJson(await fetchImpl(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json", "User-Agent": "vagas-nordestinas" },
    signal,
  }));

  let providerUserId = "";
  let email = "";
  let emailVerified = false;
  let name = "";
  if (config.provider === "google") {
    const info = (await get("https://openidconnect.googleapis.com/v1/userinfo")) as Json;
    providerUserId = text(info.sub);
    email = text(info.email);
    emailVerified = info.email_verified === true || info.email_verified === "true";
    name = text(info.name);
  } else {
    const profile = (await get("https://api.github.com/user")) as Json;
    const emails = await get("https://api.github.com/user/emails");
    const primary = Array.isArray(emails) ? (emails as Json[]).find((e) => e.primary === true && e.verified === true) : undefined;
    providerUserId = typeof profile.id === "number" ? String(profile.id) : "";
    email = text(primary?.email);
    emailVerified = Boolean(primary);
    name = text(profile.name) || text(profile.login);
  }
  email = email.toLowerCase();
  if (!providerUserId || providerUserId.length > 191) throw new OAuthError("no_identity");
  if (emailVerified && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) emailVerified = false;
  return { providerUserId, email, emailVerified, name: name.slice(0, 120) || "Usuário" };
}

export type AccountDecision =
  | { action: "login"; userId: number }
  | { action: "create" }
  | { action: "link"; userId: number }
  | { action: "reject"; reason: "unverified" | "existing" | "session" | "in_use" | "email_mismatch" | "already_linked" };

/**
 * Regra contra tomada de conta: o portal não confirma e-mail no cadastro, então
 * uma conta com o mesmo e-mail pode ter sido criada por outra pessoa. Por isso
 * o vínculo só acontece com a pessoa já logada com a senha, e com o e-mail
 * confirmado pelo provedor igual ao da conta.
 */
export function decideAccount(input: {
  identity: Pick<OAuthIdentity, "email" | "emailVerified">;
  linkUserId: number | null;
  session: { id: number; email: string } | null;
  linkedUserId: number | null;
  emailTaken: boolean;
  sessionHasProvider: boolean;
}): AccountDecision {
  const { identity, linkUserId, session, linkedUserId } = input;
  if (!identity.emailVerified || !identity.email) return { action: "reject", reason: "unverified" };
  if (linkUserId !== null) {
    if (!session || session.id !== linkUserId) return { action: "reject", reason: "session" };
    if (linkedUserId !== null) {
      return linkedUserId === session.id ? { action: "login", userId: session.id } : { action: "reject", reason: "in_use" };
    }
    if (session.email.trim().toLowerCase() !== identity.email) return { action: "reject", reason: "email_mismatch" };
    if (input.sessionHasProvider) return { action: "reject", reason: "already_linked" };
    return { action: "link", userId: session.id };
  }
  if (linkedUserId !== null) return { action: "login", userId: linkedUserId };
  if (input.emailTaken) return { action: "reject", reason: "existing" };
  return { action: "create" };
}
