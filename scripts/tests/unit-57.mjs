// Card #57: validação dos alertas e casamento vaga x filtros (sem servidor).
import { validateAlertInput, jobMatchesAlert, isAlertDue } from "../../app/lib/job-alert-rules.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const base = { name: "Front em Recife", keywords: "react, vue", frequency: "weekly" };

check("alerta válido", validateAlertInput(base).ok);
check("canal padrão é e-mail", validateAlertInput(base).value.channel === "email");
check("sem nome é rejeitado", !validateAlertInput({ ...base, name: "  " }).ok);
check("nome longo é rejeitado", !validateAlertInput({ ...base, name: "x".repeat(121) }).ok);
check("sem nenhum filtro é rejeitado", !validateAlertInput({ name: "a", frequency: "daily" }).ok);
check("frequência inválida", !validateAlertInput({ ...base, frequency: "hourly" }).ok);
check("canal inválido (sms)", !validateAlertInput({ ...base, channel: "sms" }).ok);
check("modalidade inválida", !validateAlertInput({ ...base, work_model: "x' OR 1=1" }).ok);
check("senioridade inválida", !validateAlertInput({ ...base, seniority: "ninja" }).ok);
check("salário negativo", !validateAlertInput({ ...base, min_salary: -1 }).ok);
check("salário texto", !validateAlertInput({ ...base, min_salary: "5000" }).ok);
check("salário quebrado", !validateAlertInput({ ...base, min_salary: 10.5 }).ok);
check("corpo que não é objeto", !validateAlertInput([1]).ok && !validateAlertInput(null).ok);
check("remove caracteres de controle", validateAlertInput({ ...base, name: "a\u0000\u202eb" }).value.name === "a b");

const job = { title: "Desenvolvedor React Sênior", company: "Acme", description: "TypeScript", city: "Recife", state: "PE", work_mode: "Híbrido", seniority: "Sênior", salary_max: 12000 };
const f = { keywords: "", location: "", work_model: null, seniority: null, min_salary: null };
check("palavra-chave bate (uma de várias)", jobMatchesAlert(job, { ...f, keywords: "vue, react" }));
check("palavra-chave não bate", !jobMatchesAlert(job, { ...f, keywords: "java" }));
check("palavra inteira: 'act' não casa com 'react'", !jobMatchesAlert(job, { ...f, keywords: "act" }));
check("ignora acento: 'senior' casa 'Sênior'", jobMatchesAlert(job, { ...f, seniority: "senior" }));
check("senioridade diferente não passa", !jobMatchesAlert(job, { ...f, seniority: "junior" }));
check("local por cidade", jobMatchesAlert(job, { ...f, location: "recife" }));
check("local por UF", jobMatchesAlert(job, { ...f, location: "PE" }));
check("local errado", !jobMatchesAlert(job, { ...f, location: "Natal" }));
check("modalidade híbrida", jobMatchesAlert(job, { ...f, work_model: "hybrid" }));
check("modalidade remota não passa", !jobMatchesAlert(job, { ...f, work_model: "remote" }));
check("salário atende", jobMatchesAlert(job, { ...f, min_salary: 10000 }));
check("salário não atende", !jobMatchesAlert(job, { ...f, min_salary: 13000 }));
check("vaga sem salário não passa em filtro de salário", !jobMatchesAlert({ ...job, salary_max: null }, { ...f, min_salary: 1 }));
check("todos os filtros precisam bater", !jobMatchesAlert(job, { ...f, keywords: "react", location: "Natal" }));
check("palavra-chave com caracteres de regex não quebra", !jobMatchesAlert(job, { ...f, keywords: "c++, (x" }));
const now = new Date("2026-12-05T12:00:00Z");
check("nunca enviado: está na hora", isAlertDue({ active: true, frequency: "weekly", last_sent_at: null }, now));
check("pausado nunca envia", !isAlertDue({ active: false, frequency: "daily", last_sent_at: null }, now));
check("diário enviado há 2h: ainda não", !isAlertDue({ active: true, frequency: "daily", last_sent_at: "2026-12-05T10:00:00Z" }, now));
check("semanal enviado há 8 dias: sim", isAlertDue({ active: true, frequency: "weekly", last_sent_at: "2026-11-27T00:00:00Z" }, now));
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
