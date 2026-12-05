// Leva a pergunta sem resposta até o formulário de chamado, sem colocar o
// texto na URL nem gravar no navegador.
let pending = "";

export function setPendingQuestion(question) {
  pending = question;
  window.dispatchEvent(new CustomEvent("help:question", { detail: question }));
}

export const peekPendingQuestion = () => pending;
export const clearPendingQuestion = () => { pending = ""; };
export const asDescription = (question) => (question ? `Pergunta feita na ajuda: ${question}\n` : "");
