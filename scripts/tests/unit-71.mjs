// Card #71: regras dos chamados (sem servidor).
import { publicStatus, validateReply, canReply, parseTicketId, MAX_REPLY } from "../../app/lib/ticket-rules.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("estados", publicStatus("analysis") === "in_analysis" && publicStatus("waiting") === "waiting_for_user" && publicStatus("resolved") === "resolved");
check("estado desconhecido vira 'em análise'", publicStatus("x") === "in_analysis");
check("resolvido não aceita resposta", !canReply("resolved") && canReply("waiting_for_user") && canReply("in_analysis"));
check("mensagem válida é aparada", validateReply({ message: "  oi  " }).message === "oi");
check("vazia, curta ou de outro tipo é recusada", ["", " ", "a", 5, null, undefined].every((m) => "error" in validateReply({ message: m })));
check("corpo inválido", "error" in validateReply(null) && "error" in validateReply("x"));
check("limite de tamanho", "error" in validateReply({ message: "a".repeat(MAX_REPLY + 1) }) && !("error" in validateReply({ message: "a".repeat(MAX_REPLY) })));
check("caracteres de controle saem", validateReply({ message: "a\u0000b\nc" }).message === "ab\nc");
check("ID só número positivo", parseTicketId("7") === 7 && [..."0 -1 1.5 abc 1e3".split(" "), "1 OR 1=1", ""].every((v) => parseTicketId(v) === null));
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
