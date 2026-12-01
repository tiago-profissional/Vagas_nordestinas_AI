const URL_FIELDS = [
  "apply_url",
  "applyUrl",
  "application_url",
  "application_link",
  "applicationLink",
  "external_url",
  "externalUrl",
  "apply_link",
] as const;

const SOURCE_URL_FIELDS = [
  "link",
  "url",
  "source_url",
  "sourceUrl",
  "html_url",
] as const;

function normalizeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;

  const trimmed = value.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return trimmed;
  } catch {
    return null;
  }
}

function isValidWhatsAppPhone(value: string | null): boolean {
  if (!value) return false;

  const phone = value.trim().replace(/[\s().-]/g, "").replace(/^\+/, "");
  return /^[1-9]\d{6,14}$/.test(phone);
}

function isWhatsAppDirectUrl(parsed: URL): boolean {
  const hostname = parsed.hostname.toLowerCase();

  if (hostname === "wa.me") {
    const pathSegments = parsed.pathname.split("/").filter(Boolean);
    if (pathSegments.length !== 1) return false;

    try {
      return isValidWhatsAppPhone(decodeURIComponent(pathSegments[0]));
    } catch {
      return false;
    }
  }

  return (
    hostname === "api.whatsapp.com" &&
    parsed.pathname.replace(/\/+$/, "").toLowerCase() === "/send" &&
    isValidWhatsAppPhone(parsed.searchParams.get("phone"))
  );
}

function isGenericWhatsAppShareUrl(value: string): boolean {
  const parsed = new URL(value);
  const hostname = parsed.hostname.toLowerCase();
  const isWhatsAppShareHost =
    hostname === "wa.me" ||
    (hostname === "api.whatsapp.com" &&
      parsed.pathname.replace(/\/+$/, "").toLowerCase() === "/send");

  return isWhatsAppShareHost && !isWhatsAppDirectUrl(parsed);
}

export function isGithubUrl(value: unknown): boolean {
  const normalized = normalizeHttpUrl(value);
  if (!normalized) return false;

  const hostname = new URL(normalized).hostname.toLowerCase();
  return hostname === "github.com" || hostname.endsWith(".github.com");
}

export function isDirectWhatsAppUrl(value: unknown): boolean {
  const normalized = normalizeHttpUrl(value);
  if (!normalized) return false;

  return isWhatsAppDirectUrl(new URL(normalized));
}

function extractDescriptionUrls(value: unknown): string[] {
  if (typeof value !== "string" || !value) return [];

  const candidates: string[] = [];
  const patterns = [
    /\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/gi,
    /<a\b[^>]*href\s*=\s*["'](https?:\/\/[^"']+)["'][^>]*>/gi,
    /https?:\/\/[^\s<>"']+/gi,
  ];

  for (const pattern of patterns) {
    for (const match of value.matchAll(pattern)) {
      candidates.push((match[1] || match[0]).replace(/[),.;!?]+$/, ""));
    }
  }

  return [...new Set(candidates)];
}

export function resolveJobUrl(
  job: Record<string, unknown> | null | undefined,
): string {
  if (!job) return "";

  const descriptionUrls = extractDescriptionUrls(job.description);
  const preferredCandidates = [
    ...URL_FIELDS.map((field) => job[field]),
    ...descriptionUrls,
    ...SOURCE_URL_FIELDS.map((field) => job[field]),
  ];

  for (const candidate of preferredCandidates) {
    const url = normalizeHttpUrl(candidate);
    if (url && !isGenericWhatsAppShareUrl(url) && !isGithubUrl(url)) return url;
  }

  for (const candidate of preferredCandidates) {
    const url = normalizeHttpUrl(candidate);
    if (url && !isGenericWhatsAppShareUrl(url)) return url;
  }

  return "";
}
