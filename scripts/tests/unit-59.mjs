// Card #59: regras de confirmação e antes/depois (sem servidor).
import { normalizeProfile, diffProfiles, validateConfirmation } from "../../app/lib/resume-profile.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };
const base = normalizeProfile({ name: "Ana", skills: ["SQL"], experience: [{ title: "Dev", company: "A" }] });

check("sem mudança, nada a mostrar", diffProfiles(base, base).length === 0);
const next = { ...base, name: "Ana Lima", skills: ["SQL", "Git"], experience: [] };
const changes = diffProfiles(base, next);
check("aponta exatamente os campos mudados", changes.map((c) => c.field).join() === "name,skills,experience");
check("mostra antes e depois", changes[0].before === "Ana" && changes[0].after === "Ana Lima");
check("original não é alterado", base.name === "Ana" && base.experience.length === 1);

const send = (extra) => validateConfirmation({ profile: base, confirm: true, revision: 0, ...extra });
check("confirmação válida", !("error" in send()));
check("sem confirm nada é salvo", "error" in send({ confirm: false }) && "error" in send({ confirm: "true" }));
check("revisão obrigatória", "error" in send({ revision: undefined }) && "error" in send({ revision: -1 }) && "error" in send({ revision: "0" }));
check("perfil inválido", "error" in send({ profile: { name: 1 } }) && "error" in send({ profile: null }));
check("nome obrigatório", "error" in send({ profile: { ...base, name: "  " } }));
check("e-mail inválido", "error" in send({ profile: { ...base, email: "x" } }));
check("campo desconhecido é ignorado", !("userConfirmedAt" in send({ profile: { ...base, userConfirmedAt: "2000-01-01" } }).profile));
check("corpo que não é objeto", "error" in validateConfirmation([]) && "error" in validateConfirmation(null));
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
