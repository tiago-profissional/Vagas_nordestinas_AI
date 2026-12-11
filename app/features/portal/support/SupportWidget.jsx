import { useEffect, useRef, useState } from "react";

import { MAX_QUESTION } from "@/app/lib/help-search";
import { Link, useNavigate } from "../shared/navigation/router";
import { useCurrentUser } from "../shared/hooks/useCurrentUser.js";
import AiMode from "../../../components/ai/AiMode";
import { setPendingQuestion } from "./help/pendingQuestion.js";
import { useTermsPending } from "../legal/terms-acceptance.js";
import "../styles/support/SupportWidget.css";

const SUGGESTIONS = [
  "Como recupero minha senha?",
  "Como envio meu currículo?",
  "Como me candidato a uma vaga?",
  "Como excluo minha conta?",
];

export default function SupportWidget() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const termsPending = useTermsPending();
  const isAdmin = user?.role === "admin";
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const log = useRef(null);
  const last = messages[messages.length - 1];

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, loading, open]);

  async function ask(text) {
    const asked = text.trim();
    if (loading || asked.length < 3) return;
    const history = messages.map((m) => m.question).slice(-3);
    setLoading(true);
    setError("");
    setQuestion("");
    try {
      const response = await fetch("/api/support/help/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: asked, history }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) throw new Error(data?.message || "Muitas perguntas ou serviço indisponível. Tente mais tarde.");
      setMessages((list) => [...list, { question: asked, result: data }]);
    } catch (failure) {
      setQuestion(asked);
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  function submit(event) {
    event.preventDefault();
    ask(question);
  }

  function onKeyDown(event) {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    ask(question);
  }

  function openTicket() {
    setPendingQuestion(question.trim() || last?.question || "");
    setOpen(false);
    navigate("/relatar-problema");
  }

  // Sem o aceite dos termos não há chat, nem por cima da janela nem nos documentos.
  if (termsPending) return null;

  return (
    <div className="support-widget-container">
      {open && (
        <section className="support-card support-card--help" role="dialog" aria-label="Ajuda">
          <div className="support-card-header">
            <h2 className="support-card-title">Assistente de ajuda</h2>
            <button type="button" className="support-close-btn" onClick={() => setOpen(false)} aria-label="Fechar ajuda">✕</button>
          </div>

          <div className="support-chat" ref={log} aria-live="polite">
            <p className="support-bubble">Olá! Pergunte sobre o uso do portal.</p>
            {messages.length === 0 && !loading && (
              <div className="support-suggestions">
                {SUGGESTIONS.map((text) => (
                  <button key={text} type="button" className="support-attach-btn" onClick={() => ask(text)}>{text}</button>
                ))}
              </div>
            )}
            {messages.map(({ question: asked, result }, index) => (
              <div key={index} className="support-turn">
                <p className="support-bubble support-bubble--user">{asked}</p>
                <div className="support-bubble">
                  <p>{result.answer}</p>
                  <p><AiMode mode={result.mode === "ai" ? "ai" : "rules"} /></p>
                  {result.sources.length > 0 && (
                    <ul className="support-sources">
                      {result.sources.map((source) => (
                        <li key={source.slug}>
                          Fonte: <Link to={`/ajuda/${source.slug}`} onClick={() => setOpen(false)}>{source.title}</Link>
                          <small> (revisado em {source.reviewedAt.split("-").reverse().join("/")})</small>
                          {result.ambiguous && <p>{source.excerpt}</p>}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ))}
            {loading && <p className="support-bubble">Procurando...</p>}
          </div>

          {error && <p role="alert">{error}</p>}
          <form className="support-chat-form" onSubmit={submit}>
            <label className="support-visually-hidden" htmlFor="help-question">Sua pergunta</label>
            <textarea
              id="help-question"
              className="support-textarea"
              rows={2}
              value={question}
              maxLength={MAX_QUESTION}
              onChange={(e) => setQuestion(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Escreva sua pergunta"
            />
            <button type="submit" className="support-submit-btn" disabled={loading || question.trim().length < 3}>Enviar</button>
          </form>
          <button type="button" className="support-attach-btn" onClick={openTicket}>
            {last && !last.result.answered ? "Abrir chamado com minha pergunta" : "Falar com o suporte"}
          </button>
          <p className="support-metadata-note">
            Respostas baseadas nos <Link to="/ajuda" onClick={() => setOpen(false)}>artigos de ajuda</Link> e podem ser geradas por IA (Google Gemini). Não escreva dados pessoais. O assistente não vê sua conta.
            {isAdmin && <> <Link to="/tickets" onClick={() => setOpen(false)}>Painel de chamados</Link></>}
          </p>
        </section>
      )}
      <button
        type="button"
        className={`support-launcher-btn ${open ? "active" : ""}`}
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label="Abrir ajuda"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20 2H4c-1.1 0-1.99.9-1.99 2L2 22l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2zM6 9h12v2H6V9zm8 5H6v-2h8v2zm4-6H6V6h12v2z" />
        </svg>
      </button>
    </div>
  );
}
