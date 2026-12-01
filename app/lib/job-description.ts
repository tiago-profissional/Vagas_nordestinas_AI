const NAMED_HTML_ENTITIES: Record<string, string> = {
  AMP: "&",
  Aacute: "Á",
  Atilde: "Ã",
  Ccedil: "Ç",
  Eacute: "É",
  Iacute: "Í",
  Oacute: "Ó",
  Otilde: "Õ",
  Uacute: "Ú",
  aacute: "á",
  acirc: "â",
  agrave: "à",
  amp: "&",
  apos: "'",
  atilde: "ã",
  bull: "•",
  ccedil: "ç",
  copy: "©",
  eacute: "é",
  ecirc: "ê",
  egrave: "è",
  euro: "€",
  gt: ">",
  hellip: "…",
  ldquo: "“",
  lsquo: "‘",
  lt: "<",
  mdash: "—",
  micro: "µ",
  middot: "·",
  nbsp: " ",
  ndash: "–",
  oacute: "ó",
  ocirc: "ô",
  ograve: "ò",
  ordm: "º",
  ordf: "ª",
  otilde: "õ",
  pound: "£",
  quot: '"',
  rdquo: "”",
  reg: "®",
  rsquo: "’",
  trade: "™",
  uacute: "ú",
};

function decodeHtmlEntities(value: string): string {
  return value.replace(
    /&(#(?:x[0-9a-f]+|\d+)|[a-z][a-z0-9]+);/gi,
    (entity, name: string) => {
      if (name[0] !== "#") {
        const namedEntity = NAMED_HTML_ENTITIES[name];
        if (namedEntity) return namedEntity;

        const accent = /^([AEIOUYaeiouy])(acute|grave|circ|tilde|uml)$/.exec(name);
        if (accent) {
          const accentMark: Record<string, string> = {
            acute: "\u0301",
            circ: "\u0302",
            grave: "\u0300",
            tilde: "\u0303",
            uml: "\u0308",
          };
          return `${accent[1]}${accentMark[accent[2]]}`.normalize("NFC");
        }

        const cedilla = /^([Cc])cedil$/.exec(name);
        if (cedilla) return `${cedilla[1]}\u0327`.normalize("NFC");
        return entity;
      }

      const codePoint = name[1]?.toLowerCase() === "x"
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
      if (
        !Number.isInteger(codePoint) ||
        codePoint <= 0 ||
        codePoint > 0x10ffff ||
        (codePoint >= 0xd800 && codePoint <= 0xdfff)
      ) {
        return "\uFFFD";
      }
      return String.fromCodePoint(codePoint);
    },
  );
}

export function sanitizeJobDescription(description: unknown): string {
  if (description === null || description === undefined || description === "") {
    return "Nenhuma descrição fornecida para esta vaga.";
  }

  let text = String(description);
  for (let pass = 0; pass < 3; pass += 1) {
    const decoded = decodeHtmlEntities(text);
    if (decoded === text) break;
    text = decoded;
  }

  return text
    .replace(/<!--[\s\S]*?(?:-->|$)/g, " ")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " ")
    .replace(/<(iframe|object|svg|math|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<(iframe|object|svg|math|noscript)\b[^>]*\/?>/gi, " ")
    .replace(/<br\b[^>]*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "\n- ")
    .replace(/<\/(?:p|div|h[1-6]|ul|ol|li|section|article|blockquote|pre|table|tr)\s*>/gi, "\n")
    .replace(/<(?:p|div|h[1-6]|ul|ol|section|article|blockquote|pre|table|tr)\b[^>]*>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>?/gi, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/\[(.*?)\]\((.*?)\)/g, "$1")
    .replace(/^\s*[-*]\s+/gm, "- ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
