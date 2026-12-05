import { useEffect, useState } from "react";

import { CATEGORY_LABELS } from "../types/Ticket";
import { TICKET_STATUS_LABELS, MAX_REPLY } from "@/app/lib/ticket-rules";
import Headers from "../../shared/Headers.jsx";
import Footer from "../../shared/Footer.jsx";
import { Link } from "../../shared/navigation/router";
import "../../styles/support/MyTickets.css";

async function request(path, init) {
  const response = await fetch(`/api/tickets/mine${path}`, { credentials: "same-origin", cache: "no-store", ...init });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.message || "Não foi possível carregar seus chamados.");
  return data;
}

const when = (value) => new Date(value).toLocaleString("pt-BR");
const Status = ({ value }) => <span className={`my-tickets__status my-tickets__status--${value}`}>{TICKET_STATUS_LABELS[value]}</span>;

function useLoad(path) {
  const [state, setState] = useState({ path: null, data: null, error: "" });
  useEffect(() => {
    let active = true;
    request(path)
      .then((data) => { if (active) setState({ path, data, error: "" }); })
      .catch((error) => { if (active) setState({ path, data: null, error: error.message }); });
    return () => { active = false; };
  }, [path]);
  const current = state.path === path ? state : { data: null, error: "" };
  return [current, (data) => setState({ path, data, error: "" })];
}

function TicketList() {
  const [{ data, error }] = useLoad("");
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Carregando chamados...</p>;
  if (!data.tickets.length) return <p>Você ainda não abriu nenhum chamado.</p>;
  return (
    <ul className="my-tickets__list">
      {data.tickets.map((ticket) => (
        <li key={ticket.id}>
          <Link to={`/meus-chamados/${ticket.id}`} className="my-tickets__card">
            <strong>{ticket.title}</strong>
            <span>{ticket.code} · {CATEGORY_LABELS[ticket.category] ?? ticket.category}{ticket.priority ? ` · prioridade ${ticket.priority}` : ""}</span>
            <Status value={ticket.status} />
            <span>Atualizado em {when(ticket.updatedAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function TicketDetail({ id }) {
  const [{ data, error }, setData] = useLoad(`/${encodeURIComponent(id)}`);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");

  async function send(event) {
    event.preventDefault();
    setSending(true);
    setSendError("");
    try {
      setData(await request(`/${encodeURIComponent(id)}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
      }));
      setMessage("");
    } catch (failure) {
      setSendError(failure.message);
    } finally {
      setSending(false);
    }
  }

  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p role="status">Carregando chamado...</p>;
  const { ticket, messages } = data;
  return (
    <article>
      <h2>{ticket.title}</h2>
      <p>{ticket.code} · {CATEGORY_LABELS[ticket.category] ?? ticket.category}{ticket.priority ? ` · prioridade ${ticket.priority}` : ""}</p>
      <Status value={ticket.status} />
      <ol className="my-tickets__thread">
        <li><strong>Você</strong> · {when(ticket.createdAt)}<p>{ticket.description}</p></li>
        {messages.map((m) => (
          <li key={m.id}><strong>{m.author === "support" ? "Suporte" : "Você"}</strong> · {when(m.createdAt)}<p>{m.body}</p></li>
        ))}
      </ol>
      {data.canReply ? (
        <form className="my-tickets__form" onSubmit={send}>
          <label>
            Responder
            <textarea rows={4} maxLength={MAX_REPLY} value={message} onChange={(e) => setMessage(e.target.value)} required />
          </label>
          {sendError && <p role="alert">{sendError}</p>}
          <button type="submit" disabled={sending || message.trim().length < 2}>{sending ? "Enviando..." : "Enviar resposta"}</button>
        </form>
      ) : (
        <p>Este chamado foi resolvido. Se precisar, abra um novo.</p>
      )}
    </article>
  );
}

export default function MyTickets({ ticketId }) {
  return (
    <>
      <Headers />
      <main className="my-tickets">
        <h1>Meus chamados</h1>
        <p>
          {ticketId && <><Link to="/meus-chamados">← Voltar à lista</Link>{" · "}</>}
          <Link to="/relatar-problema">Abrir novo chamado</Link>
        </p>
        {ticketId ? <TicketDetail key={ticketId} id={ticketId} /> : <TicketList />}
      </main>
      <Footer />
    </>
  );
}
