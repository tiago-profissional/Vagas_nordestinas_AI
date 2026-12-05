import { useState } from "react";

import { MAX_QUESTION } from "@/app/lib/help-search";
import { Link, useNavigate } from "../shared/navigation/router";
import { useCurrentUser } from "../shared/hooks/useCurrentUser.js";
import { setPendingQuestion } from "./help/pendingQuestion.js";
import "../styles/support/SupportWidget.css";

export default function SupportWidget() {
  const navigate = useNavigate();
  const user = useCurrentUser();
  const isAdmin = user?.role === "admin";
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [asked, setAsked] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function ask(event) {
    event.preventDefault();
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/support/help/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.message || "Muitas perguntas ou serviço indisponível. Tente mais tarde.");
      setAsked(question.trim());
      setResult(data);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setLoading(false);
    }
  }

  function openTicket() {
    setPendingQuestion(asked || question.trim());
    setOpen(false);
    navigate("/relatar-problema");
  }

  return (
    <div className="support-widget-container">
      {open && (
        <section className="support-card support-card--help" role="dialog" aria-label="Ajuda">
          <div className="support-card-header">
            <h2 className="support-card-title">Ajuda</h2>
            <button type="button" className="support-close-btn" onClick={() => setOpen(false)} aria-label="Fechar ajuda">✕</button>
          </div>
          <form className="support-form" onSubmit={ask}>
            <label className="support-label" htmlFor="help-question">Pergunte sobre o uso do portal</label>
            <textarea
              id="help-question"
              className="support-textarea"
              value={question}
              maxLength={MAX_QUESTION}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ex.: como recupero minha senha?"
              required
            />
            <button type="submit" className="support-submit-btn" disabled={loading || question.trim().length < 3}>
              {loading ? "Procurando..." : "Perguntar"}
            </button>
          </form>
          <div aria-live="polite">
            {error && <p role="alert">{error}</p>}
            {result && <p>{result.answer}</p>}
            {result?.sources?.length > 0 && (
              <>
                <p className="support-label">Fontes</p>
                <ul>
                  {result.sources.map((source) => (
                    <li key={source.slug}>
                      <Link to={`/ajuda/${source.slug}`} onClick={() => setOpen(false)}>{source.title}</Link>
                      <small> (versão {source.version}, revisado em {source.reviewedAt.split("-").reverse().join("/")})</small>
                      {result.ambiguous && <p>{source.excerpt}</p>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <p>
            <button type="button" className="support-attach-btn" onClick={openTicket}>
              {result && !result.answered ? "Abrir chamado com minha pergunta" : "Falar com o suporte"}
            </button>
          </p>
          <p className="support-metadata-note">
            Respostas vêm só dos <Link to="/ajuda" onClick={() => setOpen(false)}>artigos de ajuda</Link>. A ajuda não vê sua conta.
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
