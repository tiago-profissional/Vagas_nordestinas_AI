// Cloudflare Turnstile (captcha) preparado e opcional.
// Fica ATIVO somente se TURNSTILE_SECRET_KEY estiver definida. Antes de
// definir a variável, o frontend precisa enviar o token no campo
// "turnstileToken" do corpo JSON (widget com NEXT_PUBLIC_TURNSTILE_SITE_KEY).

export function isTurnstileEnabled() {
  return Boolean(process.env.TURNSTILE_SECRET_KEY?.trim());
}

export async function verifyTurnstile(token: unknown, ip: string) {
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return false;
  }

  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip && ip !== "local") form.set("remoteip", ip);
    const response = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: form,
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      },
    );
    if (!response.ok) return false;
    const data: unknown = await response.json();
    return (
      typeof data === "object" &&
      data !== null &&
      "success" in data &&
      data.success === true
    );
  } catch {
    return false;
  }
}
