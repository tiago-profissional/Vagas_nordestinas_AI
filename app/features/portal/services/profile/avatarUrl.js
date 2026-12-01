export function resolveAvatarUrl(url, cacheBust = false) {
  if (typeof url !== "string" || !url.trim()) return "";

  const value = url.trim();
  const normalizedPath = value.replace(/^\/api\/uploads\//, "/uploads/");
  const isWebUrl = /^https?:\/\//i.test(value);
  const isInlineUrl = /^(blob:|data:)/i.test(value);
  let resolved = isWebUrl || isInlineUrl
    ? value
    : normalizedPath.startsWith("/")
      ? normalizedPath
      : `/${normalizedPath}`;

  if (cacheBust && !isInlineUrl) {
    const parsed = new URL(resolved, "http://avatar.local");
    const version =
      cacheBust === true ? Date.now() : String(cacheBust);
    parsed.searchParams.set("v", String(version));
    resolved = isWebUrl
      ? parsed.toString()
      : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  }

  return resolved;
}
