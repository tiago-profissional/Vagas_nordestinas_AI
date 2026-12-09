import { useEffect, useRef, useState } from "react";

import { MAX_REPLY, TICKET_STATUS_LABELS, type PublicTicketStatus } from "../../../lib/ticket-rules";

type Detail = {
  ticket: { id: number; code: string; title: string; description: string; status: PublicTicketStatus; createdAt: string };
  canReply: boolean;
  messages: { id: number; author: "user" | "support"; body: string; createdAt: string }[];
};

const when = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

async function request(path: string, init?: RequestInit): Promise<Detail> {
  const response = await fetch(`/api/tickets/${path}`, { credentials: "same-origin", cache: "no-store", ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || "Não foi possível concluir.");
  return data;
}

const send = (path: string, method: string, body: object) =>
  request(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** Atendimento de um chamado pelo admin: ler, responder e resolver. */
export default function TicketPanel({ id, onChanged, onClose }: { id: number | string; onChanged: () => void; onClose: () => void }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    let active = true;
    request(encodeURIComponent(id))
      .then((data) => active && setDetail(data))
      .catch((failure) => active && setError(failure.message));
    panel.current?.scrollIntoView({ block: "start" });
    return () => {
      active = false;
    };
  }, [id]);

  async function run(action: () => Promise<Detail>) {
    setBusy(true);
    setError("");
    try {
      setDetail(await action());
      onChanged();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível concluir.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function reply(event: React.FormEvent) {
    event.preventDefault();
    if (await run(() => send(`${id}/messages`, "POST", { message }))) setMessage("");
  }

  function resolve() {
    if (!window.confirm("Marcar como resolvido? A pessoa não poderá mais responder.")) return;
    void run(() => send(String(id), "PATCH", { status: "resolved" }));
  }

  const resolved = detail?.ticket.status === "resolved";

  return (
    <section className="tickets-panel" ref={panel} aria-label="Atendimento do chamado">
      <div className="tickets-panel-header">
        <h2>{detail ? `${detail.ticket.code} — ${detail.ticket.title}` : "Carregando chamado..."}</h2>
        <button type="button" className="tickets-link-button" onClick={onClose}>Fechar</button>
      </div>

      {error && <p className="tickets-error" role="alert">{error}</p>}

      {detail && (
        <>
          <p role="status">Situação: <strong>{TICKET_STATUS_LABELS[detail.ticket.status].replace("sua resposta", "resposta da pessoa")}</strong></p>
          <ol className="tickets-thread">
            <li><strong>Usuário</strong> · {when(detail.ticket.createdAt)}<p>{detail.ticket.description}</p></li>
            {detail.messages.map((m) => (
              <li key={m.id}><strong>{m.author === "support" ? "Suporte" : "Usuário"}</strong> · {when(m.createdAt)}<p>{m.body}</p></li>
            ))}
          </ol>

          {detail.canReply && (
            <form onSubmit={reply}>
              <label htmlFor="support-reply">Resposta do suporte</label>
              <textarea id="support-reply" rows={4} maxLength={MAX_REPLY} value={message} onChange={(e) => setMessage(e.target.value)} required />
              <button type="submit" className="tickets-primary-button" disabled={busy || message.trim().length < 2}>
                Enviar resposta
              </button>
            </form>
          )}
          {!detail.canReply && !resolved && <p>Este chamado não tem conta vinculada, então não dá para responder por aqui.</p>}
          {resolved
            ? <p>Chamado resolvido.</p>
            : <button type="button" className="tickets-link-button" disabled={busy} onClick={resolve}>Marcar como resolvido</button>}
        </>
      )}
    </section>
  );
}
