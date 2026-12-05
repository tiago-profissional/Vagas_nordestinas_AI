// Card #56: testes das regras de estado (função pura, sem servidor).
import {
  APPLICATION_STATUSES, APPLICATION_STATUS_LABELS, canChangeApplicationStatus,
  cleanApplicationNote, isFinalApplicationStatus, nextApplicationStatuses, APPLICATION_NOTE_MAX,
} from "../../app/lib/application-status.ts";

let ok = 0, fail = 0;
const check = (n, c) => { c ? ok++ : fail++; console.log(`${c ? "PASSOU" : "FALHOU"}  ${n}`); };

check("são 7 estados", APPLICATION_STATUSES.length === 7);
check("rótulos do card", ["Preparada", "Enviada", "Em análise", "Entrevista", "Aprovada", "Rejeitada", "Retirada"]
  .every((label, i) => APPLICATION_STATUS_LABELS[APPLICATION_STATUSES[i]] === label));
check("preparada -> enviada", canChangeApplicationStatus("in_progress", "applied"));
check("preparada -> aprovada NÃO (precisa enviar antes)", !canChangeApplicationStatus("in_progress", "approved"));
check("enviada -> entrevista (pode pular análise)", canChangeApplicationStatus("applied", "interview"));
check("entrevista -> em análise (nova rodada)", canChangeApplicationStatus("interview", "in_review"));
check("em análise -> enviada NÃO (voltar)", !canChangeApplicationStatus("in_review", "applied"));
check("aprovada -> retirada (recusou a oferta)", canChangeApplicationStatus("approved", "withdrawn"));
check("rejeitada é final", isFinalApplicationStatus("rejected") && nextApplicationStatuses("rejected").length === 0);
check("retirada é final", isFinalApplicationStatus("withdrawn"));
check("retirada -> enviada NÃO", !canChangeApplicationStatus("withdrawn", "applied"));
check("mesmo estado NÃO é mudança", !canChangeApplicationStatus("applied", "applied"));
check("estado desconhecido de origem", !canChangeApplicationStatus("hacked", "applied"));
check("estado desconhecido de destino", !canChangeApplicationStatus("applied", "APPLIED"));
check("injeção como estado", !canChangeApplicationStatus("applied", "applied' OR '1'='1"));
check("todo estado não final pode ser retirado", APPLICATION_STATUSES.filter((s) => !isFinalApplicationStatus(s)).every((s) => canChangeApplicationStatus(s, "withdrawn")));
check("nenhuma transição aponta para estado inexistente", APPLICATION_STATUSES.every((s) => nextApplicationStatuses(s).every((t) => APPLICATION_STATUSES.includes(t))));
check("nota: remove caracteres de controle", cleanApplicationNote("ok\u0000‮ fim") === "ok fim");
check("nota: vazia/null vira texto vazio", cleanApplicationNote(null) === "" && cleanApplicationNote("   ") === "");
check("nota: tipo errado é rejeitado", cleanApplicationNote({ a: 1 }) === null);
check("nota: no limite passa", cleanApplicationNote("x".repeat(APPLICATION_NOTE_MAX)) !== null);
check("nota: acima do limite é rejeitada", cleanApplicationNote("x".repeat(APPLICATION_NOTE_MAX + 1)) === null);
console.log(`\n${ok} de ${ok + fail} passaram`);
process.exitCode = fail ? 1 : 0;
