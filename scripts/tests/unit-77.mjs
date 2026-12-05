// Card #77: validação de idiomas, senioridade e salário (sem servidor).
import { validateLanguages, serializeLanguages, parseLanguages, validateSeniority, validateSalary, MAX_SALARY } from "../../app/lib/profile-extras.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

const list = [{ code: "pt", level: "nativo" }, { code: "en", level: "intermediario" }];
check("idiomas válidos", validateLanguages(list)?.length === 2);
check("serializa", serializeLanguages(list) === "pt:nativo,en:intermediario");
check("vai e volta", JSON.stringify(parseLanguages("pt:nativo,en:intermediario")) === JSON.stringify(list));
check("lista vazia limpa", validateLanguages([])?.length === 0 && serializeLanguages([]) === null && validateLanguages(null)?.length === 0);
check("idioma fora da lista", validateLanguages([{ code: "xx", level: "nativo" }]) === null);
check("nível fora da lista", validateLanguages([{ code: "pt", level: "mestre" }]) === null);
check("idioma repetido", validateLanguages([list[0], list[0]]) === null);
check("não é lista", validateLanguages("pt:nativo") === null);
check("chave do protótipo não passa", validateLanguages([{ code: "__proto__", level: "nativo" }]) === null && validateLanguages([{ code: "pt", level: "toString" }]) === null);
check("lixo no banco é ignorado", parseLanguages("pt:nativo,<script>:x,en,constructor:nativo").length === 1);
check("senioridade válida", validateSeniority("pleno") === "pleno");
check("senioridade vazia limpa", validateSeniority("") === null && validateSeniority(null) === null);
check("senioridade inválida", validateSeniority("ninja") === undefined && validateSeniority("' OR 1=1") === undefined && validateSeniority(1) === undefined);
check("sem salário", validateSalary(null, null, null).value.currency === null);
check("moeda padrão BRL", validateSalary(5000, null, "").value.currency === "BRL");
check("faixa válida", validateSalary(5000, 8000, "USD").ok);
check("mínimo igual ao máximo", validateSalary(5000, 5000, "BRL").ok);
check("mínimo maior que máximo", !validateSalary(9000, 8000, "BRL").ok);
check("zero e negativo", !validateSalary(0, null, "BRL").ok && !validateSalary(-1, null, "BRL").ok);
check("acima do teto", !validateSalary(MAX_SALARY + 1, null, "BRL").ok);
check("texto e decimal", !validateSalary("5000", null, "BRL").ok && !validateSalary(10.5, null, "BRL").ok);
check("moeda inválida", !validateSalary(5000, null, "BTC").ok);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
