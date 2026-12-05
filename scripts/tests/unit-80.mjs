// Card #80: comparação currículo x vaga (sem servidor).
import { containsTerm, compareWithJob, applySuggestions } from "../../app/lib/resume-compare.ts";
import { normalizeProfile, diffProfiles } from "../../app/lib/resume-profile.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("java não é javascript", !containsTerm("JavaScript avançado", "Java") && containsTerm("Java e SQL.", "java"));
check("acento e caixa não importam", containsTerm("INGLES fluente", "Inglês"));
check("termos com símbolos", containsTerm("vaga C# e C++", "C#") && containsTerm("vaga C# e C++", "C++"));
check("termo vazio não casa", !containsTerm("abc", " "));

const profile = normalizeProfile({
  name: "Ana", skills: ["Excel", "React"],
  experience: [{ title: "Dev", company: "A", description: "Consultas SQL e telas em React" }],
});
const job = { title: "Pessoa desenvolvedora React", description: "<p>Requisitos: SQL, Docker e inglês. (.*[ </p>" };
const r = compareWithJob(profile, job);
const names = (list) => list.map((x) => x.term).sort().join();
check("requisitos encontrados", names(r.present) === "React,SQL");
check("requisitos não encontrados", names(r.absent) === "Docker,Inglês");
check("diz onde encontrou", r.present.find((x) => x.term === "SQL").where.startsWith("Experiência"));
check("sugere só o que já está no currículo", r.suggestions.filter((s) => s.skill).map((s) => s.skill).join() === "SQL");
check("nunca sugere o que falta", !JSON.stringify(r.suggestions).match(/Docker|Inglês/));
check("aviso presente", /não mede/.test(r.disclaimer));
check("resultado é sempre o mesmo", JSON.stringify(compareWithJob(profile, job)) === JSON.stringify(r));

check("recusar tudo não muda nada", diffProfiles(profile, applySuggestions(profile, job, [])).length === 0);
const added = applySuggestions(profile, job, ["add:SQL"]);
check("aceitar uma muda só as habilidades", diffProfiles(profile, added).map((c) => c.field).join() === "skills" && added.skills.join() === "Excel,React,SQL");
const both = applySuggestions(profile, job, ["add:SQL", "reorder"]);
check("reordenar põe as citadas primeiro", both.skills.join() === "React,SQL,Excel");
check("id inventado é ignorado", applySuggestions(profile, job, ["add:Docker", "x"]).skills.join() === "Excel,React");
check("experiências nunca mudam", JSON.stringify(both.experience) === JSON.stringify(profile.experience) && profile.skills.join() === "Excel,React");
check("vaga sem termos conhecidos", compareWithJob(profile, { title: "x", description: "" }).present.length === 0);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
