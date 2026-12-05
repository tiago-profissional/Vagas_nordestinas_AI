import { useEffect, useId, useRef, useState } from "react";
import toast from "react-hot-toast";
import { Flag } from "lucide-react";
import { fetchMyJobReportApi, reportJobApi } from "../services/jobs/jobsApi.js";
import { useNavigate } from "../shared/navigation/router";

const REASONS = [
  { value: "scam", label: "Golpe ou fraude", hint: "Pede dinheiro, dados bancários ou parece falsa." },
  { value: "expired", label: "Vaga expirada", hint: "Já foi preenchida ou o link não funciona." },
  { value: "wrong_info", label: "Informação errada", hint: "Salário, local ou empresa não conferem." },
  { value: "other", label: "Outro", hint: "Descreva o problema na observação." },
];

const STATUS_LABEL = {
  open: "Aberto",
  in_review: "Em análise",
  resolved: "Resolvido",
};

const MAX_DETAILS = 1000;

/** Card #54: reportar vaga (modal com motivo e observação, mostra o status). */
export default function ReportJobButton({ job }) {
  const navigate = useNavigate();
  const dialogRef = useRef(null);
  const formId = useId();
  const jobId = job?.id === undefined || job?.id === null ? "" : String(job.id);
  const [reportState, setReportState] = useState({ jobId: "", report: null });
  const [reason, setReason] = useState("");
  const [details, setDetails] = useState("");
  const [sending, setSending] = useState(false);

  const report = reportState.jobId === jobId ? reportState.report : null;

  useEffect(() => {
    if (!jobId) return undefined;
    let hasSession = false;
    try {
      hasSession = Boolean(localStorage.getItem("user"));
    } catch {
      hasSession = false;
    }
    if (!hasSession) return undefined;
    const controller = new AbortController();
    fetchMyJobReportApi(job, { signal: controller.signal })
      .then((found) => setReportState({ jobId, report: found }))
      .catch(() => {});
    return () => controller.abort();
    // Busca uma vez por vaga aberta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  if (!jobId) return null;

  function open() {
    setReason("");
    setDetails("");
    dialogRef.current?.showModal();
  }

  function close() {
    dialogRef.current?.close();
  }

  async function submit(event) {
    event.preventDefault();
    if (sending) return;
    if (!reason) {
      toast.error("Escolha um motivo.");
      return;
    }
    if (reason === "other" && !details.trim()) {
      toast.error("Descreva o problema quando o motivo for “Outro”.");
      return;
    }
    setSending(true);
    try {
      const saved = await reportJobApi(job, reason, details);
      setReportState({ jobId, report: saved });
      close();
      toast.success("Obrigado! Sua denúncia foi registrada e será analisada.");
    } catch (error) {
      if (error?.status === 401) {
        close();
        toast.error("Entre na sua conta para reportar uma vaga.");
        navigate("/login");
      } else if (error?.status === 409 && error.report) {
        setReportState({ jobId, report: error.report });
        close();
        toast(error.message);
      } else {
        toast.error(error?.message || "Não foi possível enviar o report.");
      }
    } finally {
      setSending(false);
    }
  }

  if (report) {
    return (
      <p className="jd-report-status" role="status">
        <Flag size={16} aria-hidden="true" />
        <span>
          Você reportou esta vaga · Status:{" "}
          <strong>{STATUS_LABEL[report.status] || report.status}</strong>
        </span>
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        className="jd-report-btn"
        onClick={open}
        aria-haspopup="dialog"
      >
        <Flag size={16} aria-hidden="true" />
        <span>Reportar vaga</span>
      </button>

      <dialog
        ref={dialogRef}
        className="jd-report-dialog"
        aria-labelledby={`${formId}-title`}
      >
        <form onSubmit={submit} className="jd-report-form">
          <header className="jd-report-form__header">
            <h2 id={`${formId}-title`}>Reportar vaga</h2>
            <button
              type="button"
              className="jd-report-form__close"
              onClick={close}
              aria-label="Fechar"
            >
              ✕
            </button>
          </header>

          <fieldset className="jd-report-form__reasons">
            <legend>Qual é o problema com “{job.title || "esta vaga"}”?</legend>
            {REASONS.map((option) => (
              <label key={option.value} className="jd-report-form__reason">
                <input
                  type="radio"
                  name="reason"
                  value={option.value}
                  checked={reason === option.value}
                  onChange={() => setReason(option.value)}
                  required
                />
                <span>
                  <strong>{option.label}</strong>
                  <small>{option.hint}</small>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="jd-report-form__details">
            <span>
              Observação {reason === "other" ? "(obrigatória)" : "(opcional)"}
            </span>
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value.slice(0, MAX_DETAILS))}
              maxLength={MAX_DETAILS}
              rows={4}
              required={reason === "other"}
            />
            <small>{details.length}/{MAX_DETAILS}</small>
          </label>

          <footer className="jd-report-form__actions">
            <button type="button" className="jd-report-form__cancel" onClick={close}>
              Cancelar
            </button>
            <button type="submit" className="jd-report-form__submit" disabled={sending}>
              {sending ? "Enviando..." : "Enviar report"}
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
