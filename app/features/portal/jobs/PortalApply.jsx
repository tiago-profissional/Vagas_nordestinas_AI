import { useId, useRef, useState } from "react";
import toast from "react-hot-toast";

import { getPortalApplyPreviewApi, submitPortalApplicationApi } from "../services/jobs/jobsApi.js";
import { Link, useNavigate } from "../shared/navigation/router";

import "../styles/jobs/portalApply.css";

const MESSAGE_MAX = 1000;

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleDateString("pt-BR");
}

/** Mostra a cópia que será enviada, campo a campo, como texto (nunca como HTML). */
function SnapshotView({ snapshot }) {
  const rows = [
    ["Nome", snapshot.name],
    ["E-mail", snapshot.email],
    ...(snapshot.phone ? [["Telefone", snapshot.phone]] : []),
    ["Localização", snapshot.location],
    ["Resumo", snapshot.summary],
    ["Habilidades", snapshot.skills?.join(", ")],
    ["Idiomas", snapshot.languages?.join(", ")],
  ].filter(([, value]) => value);

  return (
    <dl className="vn-apply__data">
      {rows.map(([label, value]) => (
        <div key={label} className="vn-apply__row">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
      {snapshot.experience?.length > 0 && (
        <div className="vn-apply__row">
          <dt>Experiência</dt>
          <dd>
            <ul>
              {snapshot.experience.map((item, index) => (
                <li key={index}>
                  <strong>{item.title || "Cargo não informado"}</strong>
                  {item.company ? ` · ${item.company}` : ""}
                  {item.period ? ` (${item.period}${item.current ? ", atual" : ""})` : ""}
                  {item.description && <span className="vn-apply__sub">{item.description}</span>}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
      {snapshot.education?.length > 0 && (
        <div className="vn-apply__row">
          <dt>Formação</dt>
          <dd>
            <ul>
              {snapshot.education.map((item, index) => (
                <li key={index}>
                  <strong>{item.course || "Curso não informado"}</strong>
                  {item.institution ? ` · ${item.institution}` : ""}
                  {item.period ? ` (${item.period})` : ""}
                </li>
              ))}
            </ul>
          </dd>
        </div>
      )}
    </dl>
  );
}

/**
 * Candidatura pelo portal: prévia do que será enviado, consentimento e envio. A cópia gravada é
 * exatamente a prévia: se o currículo mudou entre a prévia e o envio, o servidor responde 409 e a
 * tela mostra a prévia nova (o aceite é desmarcado para o candidato conferir de novo).
 */
export default function PortalApply({ job, onSent }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const titleId = useId();
  const [phase, setPhase] = useState("idle"); // idle | loading | ready | error
  const [data, setData] = useState(null);
  const [problem, setProblem] = useState(null); // { message, code }
  const [alertMessage, setAlertMessage] = useState("");
  const [includePhone, setIncludePhone] = useState(false);
  const [message, setMessage] = useState("");
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentFor, setSentFor] = useState("");

  const jobId = String(job?.id ?? "");
  const sent = sentFor === jobId;

  async function loadPreview(phone) {
    setPhase("loading");
    setAgree(false);
    try {
      const result = await getPortalApplyPreviewApi(jobId, { phone });
      setData(result);
      setIncludePhone(phone);
      setPhase("ready");
    } catch (error) {
      if (error?.status === 401) {
        dialogRef.current?.close();
        toast.error("Entre na sua conta para se candidatar.");
        navigate("/login");
        return;
      }
      setProblem({
        message:
          error?.status === 404
            ? "Esta vaga não está mais disponível."
            : error?.message || "Não foi possível carregar a candidatura.",
        code: error?.code,
      });
      setPhase("error");
    }
  }

  function open() {
    setAlertMessage("");
    setProblem(null);
    setMessage("");
    dialogRef.current?.showModal();
    loadPreview(false);
  }

  function close() {
    dialogRef.current?.close();
  }

  async function submit(event) {
    event.preventDefault();
    if (sending || !agree || !data) return;
    setSending(true);
    setAlertMessage("");
    try {
      const result = await submitPortalApplicationApi(jobId, {
        accept: true,
        consent_version: data.consent.version,
        preview_hash: data.preview_hash,
        include_phone: data.include_phone,
        message,
      });
      setSentFor(jobId);
      onSent?.(result.application);
      close();
      toast.success(
        result.already
          ? "Você já tinha enviado esta candidatura."
          : "Candidatura enviada. Acompanhe em Minhas Candidaturas.",
      );
    } catch (error) {
      if (error?.status === 401) {
        close();
        toast.error("Sua sessão expirou. Entre novamente para se candidatar.");
        navigate("/login");
      } else if (error?.status === 409 && error.preview) {
        // Mudou algo desde a prévia: mostra a prévia nova e exige um novo aceite.
        setData({ ...data, ...error.preview });
        setIncludePhone(Boolean(error.preview.include_phone));
        setAgree(false);
        setAlertMessage(error.message);
      } else if (error?.status === 409 || error?.status === 404) {
        setProblem({ message: error.message, code: error.code });
        setPhase("error");
      } else {
        toast.error(error?.message || "Não foi possível enviar a candidatura.");
      }
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <p className="vn-apply__sent" role="status">
        Candidatura enviada. <Link to="/minhas-candidaturas">Ver em Minhas Candidaturas</Link>
      </p>
    );
  }

  const company = data?.job?.company || job?.company || "a empresa";
  const alreadyApplied = data?.already_applied === true;
  const withdrawn = Boolean(data?.shared_withdrawn_at);

  return (
    <>
      <button type="button" className="jd-apply-btn" onClick={open} aria-haspopup="dialog">
        <span>Candidatar-se pelo portal</span>
      </button>

      <dialog ref={dialogRef} className="vn-apply__dialog" aria-labelledby={titleId}>
        <div className="vn-apply">
          <header className="vn-apply__header">
            <h2 id={titleId}>Candidatura pelo portal</h2>
            <button type="button" className="vn-apply__close" onClick={close} aria-label="Fechar">
              ✕
            </button>
          </header>

          {phase === "loading" && <p role="status">Carregando a prévia...</p>}

          {phase === "error" && (
            <div role="alert" className="vn-apply__problem">
              <p>{problem?.message}</p>
              {(problem?.code === "resume_required" || problem?.code === "resume_incomplete") && (
                <Link to="/curriculo" className="vn-apply__link">
                  Ir para o meu currículo
                </Link>
              )}
              {problem?.code === "withdrawn" && (
                <Link to="/minhas-candidaturas" className="vn-apply__link">
                  Ir para Minhas Candidaturas
                </Link>
              )}
              <button type="button" className="vn-apply__cancel" onClick={close}>
                Fechar
              </button>
            </div>
          )}

          {phase === "ready" && data && (alreadyApplied ? (
            <div className="vn-apply__problem" role="status">
              <p>
                {withdrawn
                  ? "Você retirou esta candidatura e os dados enviados foram apagados. Para se candidatar de novo, exclua o registro em Minhas Candidaturas."
                  : `Você já enviou esta candidatura${data.shared_at ? ` em ${formatDate(data.shared_at)}` : ""}.`}
              </p>
              <Link to="/minhas-candidaturas" className="vn-apply__link">
                Ver em Minhas Candidaturas
              </Link>
              <button type="button" className="vn-apply__cancel" onClick={close}>
                Fechar
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="vn-apply__form">
              <p className="vn-apply__lead">
                Vaga <strong>{data.job.title}</strong> · empresa <strong>{company}</strong>
              </p>

              {alertMessage && (
                <p role="alert" className="vn-apply__alert">
                  {alertMessage}
                </p>
              )}

              <section aria-labelledby={`${titleId}-data`}>
                <h3 id={`${titleId}-data`}>Dados que serão enviados</h3>
                <SnapshotView snapshot={data.snapshot} />
                {data.has_phone && (
                  <label className="vn-apply__check">
                    <input
                      type="checkbox"
                      checked={includePhone}
                      onChange={(event) => loadPreview(event.target.checked)}
                      disabled={phase !== "ready" || sending}
                    />
                    <span>Incluir meu telefone</span>
                  </label>
                )}
                <p className="vn-apply__hint">
                  Vem do seu currículo confirmado. Para mudar algo, edite o currículo e abra esta tela de novo.
                </p>
              </section>

              <label className="vn-apply__message">
                <span>Mensagem para a empresa (opcional)</span>
                <textarea
                  value={message}
                  onChange={(event) => setMessage(event.target.value.slice(0, MESSAGE_MAX))}
                  maxLength={MESSAGE_MAX}
                  rows={3}
                />
                <small>{message.length}/{MESSAGE_MAX}</small>
              </label>

              <section className="vn-apply__consent" aria-labelledby={`${titleId}-consent`}>
                <h3 id={`${titleId}-consent`}>Autorização</h3>
                <div className="vn-apply__consent-text" tabIndex={0}>
                  {data.consent.paragraphs.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
                <label className="vn-apply__check">
                  <input
                    type="checkbox"
                    checked={agree}
                    onChange={(event) => setAgree(event.target.checked)}
                    disabled={sending}
                  />
                  <span>Li e autorizo o envio destes dados à empresa {company}</span>
                </label>
              </section>

              <footer className="vn-apply__actions">
                <button type="button" className="vn-apply__cancel" onClick={close}>
                  Cancelar
                </button>
                <button type="submit" className="vn-apply__submit" disabled={!agree || sending}>
                  {sending ? "Enviando..." : "Enviar candidatura"}
                </button>
              </footer>
            </form>
          ))}
        </div>
      </dialog>
    </>
  );
}
