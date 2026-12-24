/**
 * Fontes que só permitem publicar a vaga com crédito visível e link para a
 * página original (termos lidos em 24/12/2026).
 * Módulo puro, testado em scripts/tests/unit-credito-fontes.mjs.
 *
 * Himalayas: não gerar JobPosting/JSON-LD nem feed para terceiros com essas vagas.
 */
const CREDIT_SOURCES: Record<string, { name: string; host: string }> = {
  jobicy: { name: "Jobicy", host: "jobicy.com" },
  himalayas: { name: "Himalayas", host: "himalayas.app" },
  remoteok: { name: "Remote OK", host: "remoteok.com" },
  weworkremotely: { name: "We Work Remotely", host: "weworkremotely.com" },
};

const OTHER_NAMES: Record<string, string> = { github_vagas: "GitHub", quickin: "Quickin" };

const slug = (source?: string | null) => source?.trim().toLowerCase() ?? "";

/** A fonte exige crédito com link? */
export const requiresCredit = (source?: string | null) => Object.hasOwn(CREDIT_SOURCES, slug(source));

/** Nome legível da fonte; a que não conhecemos aparece como foi gravada. */
export function sourceLabel(source: string) {
  const key = slug(source);
  if (requiresCredit(key)) return CREDIT_SOURCES[key].name;
  return Object.hasOwn(OTHER_NAMES, key) ? OTHER_NAMES[key] : source;
}

function httpUrl(value?: string | null) {
  try {
    const url = new URL(value ?? "");
    return ["http:", "https:"].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

type CreditInput = { source?: string | null; sourceUrl?: string | null; url?: string | null };

/**
 * Nome e link do crédito, ou null se a fonte não exige. Vagas salvas, histórico
 * e candidaturas não guardam a fonte, só o link; sem fonte, vale o endereço.
 */
export function getSourceCredit({ source, sourceUrl, url }: CreditInput) {
  const links = [sourceUrl, url].filter((link): link is string => httpUrl(link) !== null);
  const isAt = (link: string, host: string) => {
    const { hostname } = httpUrl(link)!;
    return hostname === host || hostname.endsWith(`.${host}`);
  };
  const credit = slug(source)
    ? requiresCredit(source) && CREDIT_SOURCES[slug(source)]
    : Object.values(CREDIT_SOURCES).find(({ host }) => links.some((link) => isAt(link, host)));
  if (!credit) return null;
  // Só vale como página original o link da própria fonte; sem ele, a página inicial dela.
  return { name: credit.name, href: links.find((link) => isAt(link, credit.host)) ?? `https://${credit.host}` };
}
