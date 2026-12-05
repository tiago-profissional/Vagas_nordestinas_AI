// Card #79: nota de estrutura por regras (sem servidor).
import { scoreResume } from "../../app/lib/resume-score.ts";
import { normalizeProfile } from "../../app/lib/resume-profile.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

const empty = scoreResume(normalizeProfile({}));
check("perfil vazio vale 0", empty.total === 0);
check("máximos somam 100 (50 + 25 + 25)", empty.groups.map((g) => g.max).join() === "50,25,25");
check("aviso sobre o limite da nota", /não indica sua chance/.test(empty.disclaimer));

const full = normalizeProfile({
  name: "Ana Lima", email: "a@x.com", phone: "81999990000", location: "Recife - PE",
  summary: "Desenvolvedora com cinco anos de experiência em sistemas web, atendimento ao cliente e bancos de dados.",
  skills: ["React", "SQL", "Git", "Node", "CSS"],
  experience: [{ title: "Dev", company: "A", period: "2020 - 2024", description: "Criei 12 telas em React, CSS e Node para o time\nReduzi em 30% o tempo de consultas SQL com Git no fluxo" }],
  education: [{ course: "SI", institution: "UFPE" }],
});
const best = scoreResume(full);
check("currículo completo vale 100", best.total === 100 && best.gaps.length === 0);
check("total é a soma dos itens", best.total === best.groups.flatMap((g) => g.items).reduce((s, i) => s + i.points, 0));
check("mesma entrada, mesma nota", JSON.stringify(scoreResume(full)) === JSON.stringify(best));

const weak = scoreResume(normalizeProfile({ name: "Ana", skills: ["Kubernetes"], experience: [{ title: "Aux", company: "B", description: "Responsável por várias atividades do setor" }] }));
check("aponta campo ausente", weak.gaps.some((g) => g.field === "email"));
check("aponta período faltando", weak.gaps.some((g) => g.field === "experience.0.period"));
const vague = weak.gaps.find((g) => g.problem === "Frase vaga.");
check("frase vaga cita o trecho real", vague.excerpt === "Responsável por várias atividades do setor" && vague.field === "experience.0.description");
check("habilidade sem exemplo é apontada, sem mandar inventar", weak.gaps.some((g) => g.excerpt === "Kubernetes" && /não invente/.test(g.suggestion)));
check("todo gap explica e sugere", weak.gaps.every((g) => g.field && g.problem && g.why && g.suggestion));
const names = /react|python|java|excel|docker/i;
check("nenhuma sugestão cita habilidade que a pessoa não tem", !weak.gaps.some((g) => names.test(g.suggestion)));
check("nota fica entre 0 e 100", weak.total > 0 && weak.total < 60);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
