/**
 * Card #79: nota estrutural do currículo por regras fixas e explicáveis.
 * Sem IA: o mesmo perfil dá sempre a mesma nota. Módulo puro.
 */
import type { ResumeProfile } from "./resume-profile";

export const SCORE_DISCLAIMER =
  "A nota mede só a estrutura do currículo (preenchimento, clareza e evidências). Ela não indica sua chance de ser contratado nem a sua capacidade.";

export type ScoreItem = { label: string; points: number; max: number };
export type ScoreGroup = { key: "completeness" | "clarity" | "evidence"; label: string; points: number; max: number; items: ScoreItem[] };
export type Gap = { field: string; excerpt: string; problem: string; why: string; suggestion: string };
export type ResumeScore = { total: number; groups: ScoreGroup[]; gaps: Gap[]; disclaimer: string };

const VAGUE = /(respons[aá]vel por|ajud(ei|ava|ando)|auxili(ei|ava|ando)|v[aá]ri[ao]s (atividades|tarefas)|divers[ao]s (atividades|tarefas)|entre outr[ao]s)/i;

const bulletsOf = (text: string) => text.split("\n").map((l) => l.trim()).filter(Boolean);
const ratio = (part: number, all: number, max: number) => (all ? Math.round((part / all) * max) : 0);
const cut = (text: string) => (text.length > 160 ? `${text.slice(0, 157)}...` : text);

export function scoreResume(profile: ResumeProfile): ResumeScore {
  const gaps: Gap[] = [];
  const gap = (field: string, excerpt: string, problem: string, why: string, suggestion: string) =>
    gaps.push({ field, excerpt: cut(excerpt), problem, why, suggestion });
  const item = (label: string, points: number, max: number): ScoreItem => ({ label, points, max });

  // Preenchimento (50)
  const filled = (value: string, max: number, field: string, label: string, why: string, suggestion: string) => {
    if (!value.trim()) gap(field, "", `${label} não encontrado.`, why, suggestion);
    return item(label, value.trim() ? max : 0, max);
  };
  const completeness: ScoreItem[] = [
    filled(profile.name, 4, "name", "Nome", "Identifica o currículo.", "Escreva seu nome completo no topo."),
    filled(profile.email, 6, "email", "E-mail", "Sem contato a empresa não consegue responder.", "Inclua um e-mail que você acompanha."),
    filled(profile.phone, 5, "phone", "Telefone", "Muitas empresas chamam por telefone ou mensagem.", "Inclua o telefone com DDD."),
    filled(profile.location, 5, "location", "Cidade/estado", "Vagas presenciais e híbridas filtram por local.", "Informe cidade e estado."),
    filled(profile.summary, 8, "summary", "Resumo", "É a primeira coisa lida.", "Escreva 2 ou 3 frases sobre o que você faz e o que procura."),
  ];
  const skillPoints = profile.skills.length >= 5 ? 8 : profile.skills.length ? 4 : 0;
  completeness.push(item("Habilidades (5 ou mais)", skillPoints, 8));
  if (skillPoints < 8) {
    gap("skills", profile.skills.join(", "), profile.skills.length ? "Poucas habilidades listadas." : "Nenhuma habilidade listada.",
      "Habilidades são usadas na busca de vagas.", "Liste habilidades que você realmente tem e consegue explicar.");
  }
  completeness.push(item("Experiência", profile.experience.length ? 8 : 0, 8));
  if (!profile.experience.length) {
    gap("experience", "", "Nenhuma experiência encontrada.", "Mostra o que você já fez.",
      "Se você teve trabalho, estágio ou voluntariado, descreva. Sem experiência, destaque cursos e projetos reais.");
  }
  completeness.push(item("Formação", profile.education.length ? 6 : 0, 6));
  if (!profile.education.length) gap("education", "", "Nenhuma formação encontrada.", "Várias vagas pedem escolaridade.", "Inclua curso, instituição e período.");

  // Clareza (25)
  const size = profile.summary.trim().length;
  const goodSummary = size >= 80 && size <= 600;
  if (size && !goodSummary) {
    gap("summary", profile.summary, size < 80 ? "Resumo muito curto." : "Resumo muito longo.",
      "Um resumo entre 80 e 600 letras é lido por inteiro.", "Ajuste para 2 a 4 frases objetivas.");
  }
  let withPeriod = 0;
  let withDescription = 0;
  const bullets: { index: number; text: string }[] = [];
  profile.experience.forEach((e, index) => {
    const name = [e.title, e.company].filter(Boolean).join(" - ") || `experiência ${index + 1}`;
    if (e.period.trim()) withPeriod += 1;
    else gap(`experience.${index}.period`, name, "Experiência sem período.", "Sem datas não dá para saber a duração.", "Informe início e fim (ou 'atual').");
    if (e.description.trim()) withDescription += 1;
    else gap(`experience.${index}.description`, name, "Experiência sem descrição.", "Só o cargo não mostra o que você fez.", "Escreva de 2 a 4 tarefas ou resultados verdadeiros.");
    for (const text of bulletsOf(e.description)) bullets.push({ index, text });
  });
  const clarity = [
    item("Resumo no tamanho certo", goodSummary ? 7 : 0, 7),
    item("Experiências com período", ratio(withPeriod, profile.experience.length, 9), 9),
    item("Experiências com descrição", ratio(withDescription, profile.experience.length, 9), 9),
  ];

  // Evidências (25)
  let measured = 0;
  let specific = 0;
  for (const bullet of bullets) {
    const vague = VAGUE.test(bullet.text) || bullet.text.split(/\s+/).length < 4;
    if (/\d/.test(bullet.text)) measured += 1;
    if (vague) {
      gap(`experience.${bullet.index}.description`, bullet.text, "Frase vaga.", "Não deixa claro o que você fez.",
        "Diga a ação, a ferramenta e o resultado, só com o que aconteceu de verdade.");
    } else specific += 1;
  }
  if (bullets.length && !measured) {
    gap(`experience.${bullets[0].index}.description`, bullets[0].text, "Nenhuma tarefa tem número.",
      "Quantidades e prazos tornam o resultado verificável.", "Se você souber um número real (pessoas atendidas, prazo, volume), acrescente. Não estime o que não sabe.");
  }
  const used = `${profile.experience.map((e) => `${e.title} ${e.description}`).join(" ")} ${profile.projects.map((p) => `${p.name} ${p.description}`).join(" ")}`.toLowerCase();
  const loose = profile.skills.filter((s) => !used.includes(s.toLowerCase()));
  if (loose.length) {
    gap("skills", loose.slice(0, 8).join(", "), "Habilidades sem exemplo de uso.", "Um exemplo mostra que você aplicou a habilidade.",
      "Se usou em algum trabalho ou projeto, cite lá. Se não usou, não invente.");
  }
  const evidence = [
    // metade das frases com número já vale a pontuação cheia
    item("Tarefas com números", Math.min(12, ratio(measured * 2, bullets.length, 12)), 12),
    item("Frases específicas", ratio(specific, bullets.length, 8), 8),
    item("Habilidades com exemplo", ratio(profile.skills.length - loose.length, profile.skills.length, 5), 5),
  ];

  const group = (key: ScoreGroup["key"], label: string, items: ScoreItem[]): ScoreGroup => ({
    key, label, items, points: items.reduce((s, i) => s + i.points, 0), max: items.reduce((s, i) => s + i.max, 0),
  });
  const groups = [group("completeness", "Preenchimento", completeness), group("clarity", "Clareza", clarity), group("evidence", "Evidências", evidence)];
  return { total: groups.reduce((s, g) => s + g.points, 0), groups, gaps, disclaimer: SCORE_DISCLAIMER };
}
