// Cards #78: leitura e validação do perfil extraído (sem servidor).
import { normalizeProfile, parseAiResult, checkResumeText, extractProfileFromText } from "../../app/lib/resume-profile.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("não aceita o que não é objeto", normalizeProfile([]) === null && normalizeProfile("x") === null && normalizeProfile(null) === null);
check("objeto vazio vira perfil vazio", normalizeProfile({}).skills.length === 0);
check("tipo errado é recusado", normalizeProfile({ name: 5 }) === null && normalizeProfile({ skills: "react" }) === null && normalizeProfile({ experience: ["x"] }) === null);
check("tamanho acima do limite é recusado", normalizeProfile({ name: "a".repeat(121) }) === null && normalizeProfile({ skills: Array(81).fill("a") }) === null);
check("skills repetidas saem", normalizeProfile({ skills: ["React", "react", " ", "Node"] }).skills.join() === "React,Node");
check("'Não informado' vira vazio", normalizeProfile({ phone: "Não informado" }).phone === "");
check("caracteres de controle saem", normalizeProfile({ name: "A\u0000B" }).name === "A B");

check("IA: sem skills/experiência é inválido", parseAiResult({ name: "x" }) === null);
const ai = parseAiResult({ skills: ["a"], experience: [], aiAnalysis: [{ text: "t", status: "zzz" }, 5], score: 500 });
check("IA: nota limitada e dicas filtradas", ai.score === 100 && ai.tips.length === 1 && ai.tips[0].status === "success");
check("IA: formato errado é recusado", parseAiResult({ skills: [{}], experience: [] }) === null);

check("documento vazio", checkResumeText("   \n ") === "empty");
check("documento ilegível", checkResumeText("@@@@ #### 12345 67890 !!!! $$$$ %%%% &&&& **** 0000 1111") === "unreadable");
check("texto normal passa", checkResumeText("Maria Silva, desenvolvedora de sistemas com experiência em atendimento") === null);

const cv = `Maria da Silva
Recife - PE
maria@example.com
(81) 99999-1234

Resumo
Desenvolvedora com foco em web.

Experiência Profissional
Desenvolvedora - Empresa Alfa - jan 2022 - atual
• Criei telas em React
• Mantive APIs
Estagiária | Empresa Beta
2020 - 2021

Formação
Sistemas de Informação - UFPE - 2018 - 2022

Habilidades
React, Node.js; SQL | Git

Idiomas
Português, Inglês intermediário`;
const p = extractProfileFromText(cv);
check("nome", p.name === "Maria da Silva");
check("contato", p.email === "maria@example.com" && p.phone.includes("99999-1234") && p.location.includes("PE"));
check("habilidades", p.skills.join() === "React,Node.js,SQL,Git");
check("idiomas", p.languages.length === 2);
check("duas experiências", p.experience.length === 2 && p.experience[0].company === "Empresa Alfa" && p.experience[0].current);
check("tarefas viram descrição", p.experience[0].description.includes("Criei telas"));
check("período em linha separada", p.experience[1].period.includes("2020"));
check("formação", p.education[0].institution === "UFPE");
check("resumo", p.summary.includes("foco em web"));
check("nada é inventado", p.skills.every((s) => cv.includes(s)) && p.projects.length === 0);
const messy = extractProfileFromText("Habilidades\nExcel\nmaria@example.com\nExperiência\nVendedora - Loja\nFormação\nEnsino médio");
check("documento fora de ordem ainda é lido", messy.skills.includes("Excel") && messy.experience.length === 1 && messy.education.length === 1);
check("texto sem nada de currículo é recusado", extractProfileFromText("lorem ipsum dolor sit amet consectetur") === null);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
