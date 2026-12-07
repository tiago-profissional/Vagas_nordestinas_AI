// Página /dashboard/compare: nota e evidências (funções puras).
import { excerptFor, explainMatch, matchScore } from "../../app/lib/resume-compare.ts";

let ok = 0;
let total = 0;
const check = (name, cond) => { total++; if (cond) ok++; else console.log(`FALHOU  ${name}`); };

check("sem termos -> 0", matchScore(0, 0) === 0);
check("um termo só não vira 100%", matchScore(1, 0) === 33);
check("3 de 4 -> 75", matchScore(3, 1) === 75);
check("todos de 5 -> 100", matchScore(5, 0) === 100);

const profile = {
  name: "", email: "", phone: "", location: "", summary: "", totalExperience: "",
  skills: ["React", "SQL"], languages: [],
  experience: [{ title: "Dev", company: "X", period: "", current: false, description: "Criei APIs em Python. Cuidei do banco." }],
  education: [], projects: [],
};
const job = { title: "Dev React", description: "<p>Precisamos de Python.</p><p>Docker é diferencial.</p>" };
const result = explainMatch(profile, job);
const python = result.matched_skills.find((e) => e.skill === "Python");
check("trecho do currículo é literal", python?.resume_excerpt === "Criei APIs em Python.");
check("trecho da vaga é literal e sem HTML", python?.job_excerpt === "Precisamos de Python.");
check("termo do título aponta o título", result.matched_skills.find((e) => e.skill === "React")?.job_source === "Título");
check("o que falta aparece em separado", result.missing_gaps.join() === "Docker");
check("SQL não citado pela vaga fica fora", !result.matched_skills.some((e) => e.skill === "SQL"));
check("trecho longo é cortado", excerptFor("Python " + "a".repeat(400), ["Python"]).length === 220);
check("termo ausente -> trecho vazio", excerptFor("nada aqui", ["Python"]) === "");

console.log(`${ok} de ${total} passaram`);
process.exitCode = ok === total ? 0 : 1;
