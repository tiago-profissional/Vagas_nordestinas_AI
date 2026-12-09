// Quais vagas recebem o selo "Jobs by Adzuna" (sem servidor).
import { isFromAdzuna } from "../../app/lib/adzuna.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("pela fonte, como o scraper grava", isFromAdzuna("adzuna") && isFromAdzuna(" Adzuna "));
check("pelo link, quando não há fonte", isFromAdzuna(null, "https://www.adzuna.com.br/details/1"));
check("outra fonte e outro link", !isFromAdzuna("jooble", "https://jooble.org/x") && !isFromAdzuna(null, null));
check("domínio parecido não conta", !isFromAdzuna(null, "https://adzuna.com.br.exemplo.com/1") && !isFromAdzuna(null, "https://naoadzuna.com/1"));
check("link inválido não quebra", !isFromAdzuna(undefined, "adzuna"));

console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
