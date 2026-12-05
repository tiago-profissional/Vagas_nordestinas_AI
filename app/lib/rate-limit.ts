// Rate limit em memória (janela fixa).
//
// Limitação conhecida: o contador vive no processo. Em hospedagem serverless
// (Vercel) cada instância tem o seu, e um reinício zera tudo. Para limite
// estrito em produção, troque o armazenamento por Redis/Upstash ou por uma
// tabela no MySQL mantendo esta mesma interface.

type Bucket = { count: number; resetAt: number };

type GlobalWithBuckets = typeof globalThis & {
  rateLimitBuckets?: Map<string, Bucket>;
};

const globalWithBuckets = globalThis as GlobalWithBuckets;
const buckets = (globalWithBuckets.rateLimitBuckets ??= new Map<string, Bucket>());
const MAX_BUCKETS = 50_000;

export type RateLimitResult = {
  allowed: boolean;
  retryAfterSeconds: number;
};

function prune(now: number) {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  // Proteção de memória: se ainda estiver cheio, descarta os mais antigos.
  while (buckets.size > MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  if (buckets.size >= MAX_BUCKETS) prune(now);

  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (bucket.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }

  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * IP do cliente. Só confia em X-Forwarded-For quando TRUST_PROXY=true
 * (ou seja, quando há um proxy reverso confiável na frente do app, como a
 * Vercel). Sem isso, o header é controlado pelo atacante.
 */
export function getClientIp(request: Request) {
  if (/^(1|true|yes)$/i.test(process.env.TRUST_PROXY?.trim() || "")) {
    const forwarded = request.headers.get("x-forwarded-for");
    const first = forwarded?.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
    const real = request.headers.get("x-real-ip")?.trim();
    if (real) return real.slice(0, 64);
  }
  return "local";
}

export function tooManyRequestsResponse(retryAfterSeconds: number) {
  return new Response(
    JSON.stringify({
      message: "Muitas tentativas. Aguarde um pouco e tente novamente.",
    }),
    {
      status: 429,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfterSeconds),
      },
    },
  );
}
