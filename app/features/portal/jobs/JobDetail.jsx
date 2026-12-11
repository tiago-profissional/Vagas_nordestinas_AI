import { useState } from "react";
import toast from "react-hot-toast";
import applyIcon from "../assets/images/raio.png";
import { fetchAuthSession } from "../services/auth/authApi.js";
import {
  applyToJobApi,
  deleteApplicationApi,
  updateApplicationStatusApi,
} from "../services/jobs/jobsApi.js";
import { applicationStatusLabel } from "@/app/lib/application-status";
import { sanitizeJobDescription } from "@/app/lib/job-description";
import {
  isDirectWhatsAppUrl,
  resolveJobUrl,
} from "@/app/lib/job-url";
import { Link, useNavigate } from "../shared/navigation/router";
import PortalApply from "./PortalApply.jsx";
import SaveJobButton from "./SaveJobButton.jsx";
import ShareJobButton from "./ShareJobButton.jsx";
import ReportJobButton from "./ReportJobButton.jsx";
import useRecordJobView from "./useRecordJobView.js";
import AdzunaBadge from "@/app/components/AdzunaBadge";
import { isFromAdzuna } from "@/app/lib/adzuna";
import "../styles/jobs/JobDetail.css";

// Valores que o scraper grava no banco.
const SENIORITY_LABELS = { intern: "Estágio", junior: "Júnior", mid_level: "Pleno", senior: "Sênior" };

function JobDetail({
  job,
  loading,
  error,
  notFound,
  noSearchResults,
}) {
  const navigate = useNavigate();
  useRecordJobView(job);
  const [submitting, setSubmitting] = useState(false);
  const [applicationState, setApplicationState] = useState(null);
  const [applicationAction, setApplicationAction] = useState("");
  const application =
    applicationState?.jobId === String(job?.id)
      ? applicationState.value
      : null;

  if (loading) {
    return <div className="jd-loading">🔍 Carregando vaga...</div>;
  }

  if (error) {
    return <div className="jd-error">⚠️ Erro: {error}</div>;
  }

  if (noSearchResults) {
    return (
      <div className="jd-empty">
        <h2>Vaga não encontrada</h2>
        <p>Tente pesquisar por outro cargo, empresa, cidade ou estado.</p>
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="jd-empty">
        <h2>Vaga não encontrada</h2>
        <p>Essa vaga não existe ou não está mais disponível.</p>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="jd-empty">
        ✨ Selecione uma vaga para ver os detalhes
      </div>
    );
  }

  function normalizeText(value) {
    return String(value || "").trim().toLowerCase();
  }

  function formatCurrency(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) {
      return null;
    }
    return number.toLocaleString("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    });
  }

  function extractSalaryFromDescription(description) {
    if (!description) return null;
    const text = String(description);
    const rangeMatch = text.match(/R\$\s*([\d.]+)\s*(?:a|até|[-–—])\s*R?\$?\s*([\d.]+)/i);

    if (rangeMatch) {
      const minimum = rangeMatch[1].replace(/\./g, "");
      const maximum = rangeMatch[2].replace(/\./g, "");
      const formattedMinimum = formatCurrency(minimum);
      const formattedMaximum = formatCurrency(maximum);

      if (formattedMinimum && formattedMaximum) {
        return `${formattedMinimum} – ${formattedMaximum}`;
      }
    }

    const singleMatch = text.match(/R\$\s*([\d.]+)/i);
    if (singleMatch) {
      const salary = singleMatch[1].replace(/\./g, "");
      return formatCurrency(salary);
    }
    return null;
  }

  function formatSalary() {
    const minimum = formatCurrency(job.salary_min);
    const maximum = formatCurrency(job.salary_max);

    if (minimum && maximum) return `${minimum} – ${maximum}`;
    if (minimum) return `A partir de ${minimum}`;
    if (maximum) return `Até ${maximum}`;

    return extractSalaryFromDescription(job.description) || "Salário a combinar";
  }

  function getWorkModeText(mode) {
    const normalizedMode = normalizeText(mode);
    switch (normalizedMode) {
      case "remote":
      case "remoto":
        return "Remoto";
      case "hybrid":
      case "hibrido":
      case "híbrido":
        return "Híbrido";
      case "onsite":
      case "on-site":
      case "presencial":
        return "Presencial";
      default:
        return mode || "Não informado";
    }
  }

  function getEmploymentTypeText(type) {
    const normalizedType = normalizeText(type);
    switch (normalizedType) {
      case "full_time":
      case "full-time":
      case "tempo integral":
        return "Tempo integral";
      case "part_time":
      case "part-time":
      case "meio período":
        return "Meio período";
      case "internship":
      case "estágio":
        return "Estágio";
      case "pj":
        return "PJ";
      case "clt":
        return "CLT";
      default:
        return type || "Não informado";
    }
  }

  function getLocation() {
    const city = String(job.city || "").trim();
    const state = String(job.state || "").trim();
    if (city && state) return `${city}, ${state}`;
    if (city) return city;
    if (state) return state;

    const workMode = getWorkModeText(job.work_mode || job.work_model || job.modality);
    if (workMode === "Remoto") return "Remoto";
    return "Não informada";
  }

  function getSkills() {
    if (Array.isArray(job.skills)) return job.skills.filter(Boolean);
    if (typeof job.skills === "string") {
      try {
        const parsedSkills = JSON.parse(job.skills);
        return Array.isArray(parsedSkills) ? parsedSkills.filter(Boolean) : [];
      } catch {
        return job.skills.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    return [];
  }

  function formatDate(value) {
    if (!value) return "Não informada";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "Não informada";
    return date.toLocaleDateString("pt-BR");
  }

  const applyUrl = resolveJobUrl(job);
  const isWhatsAppApplyUrl = isDirectWhatsAppUrl(applyUrl);
  // Vaga de recrutador que recebe candidatura pelo portal: botão do portal (com consentimento).
  const portalApply =
    job.accepts_portal_applications === true && String(job.id).startsWith("recruiter-");
  const applyActionLabel = isWhatsAppApplyUrl
    ? "Candidatar-se via WhatsApp"
    : portalApply
      ? "Candidatar-se no site da empresa"
      : "Candidatar-se";

  async function handleApply(event) {
    if (submitting) {
      event.preventDefault();
      return;
    }

    setSubmitting(true);
    const toastId = toast.loading("Enviando candidatura...");

    try {
      const session = await fetchAuthSession();
      if (!session?.user) {
        toast.dismiss(toastId);
        toast.error("Entre na sua conta para acompanhar esta candidatura.");
        navigate("/login");
        return;
      }

      const savedApplication = await applyToJobApi(job);
      setApplicationState({ jobId: String(job.id), value: savedApplication });
      toast.success(
        savedApplication.status !== "in_progress"
          ? `Você já acompanha esta candidatura (${applicationStatusLabel(savedApplication.status)}).`
          : applyUrl
            ? "Vaga registrada. Continue sua candidatura na outra aba."
            : "Vaga registrada em Minhas Candidaturas.",
        { id: toastId },
      );
    } catch (err) {
      const message = String(err?.message || "");
      if (err?.status === 401) {
        toast.dismiss(toastId);
        toast.error("Sua sessão expirou. Entre novamente para acompanhar a candidatura.");
        navigate("/login");
      } else {
        toast.error(message || "Erro ao se candidatar.", { id: toastId });
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmApplication() {
    if (!application || applicationAction) return;
    setApplicationAction("confirm");
    try {
      const updated = await updateApplicationStatusApi(application.id, "applied");
      setApplicationState({ jobId: String(job.id), value: updated });
      toast.success("Candidatura confirmada.");
    } catch (error) {
      toast.error(error.message || "Não foi possível confirmar a candidatura.");
    } finally {
      setApplicationAction("");
    }
  }

  async function removeApplication() {
    if (!application || applicationAction) return;
    setApplicationAction("remove");
    try {
      await deleteApplicationApi(application.id);
      setApplicationState(null);
      toast.success("Registro removido de Minhas Candidaturas.");
    } catch (error) {
      toast.error(error.message || "Não foi possível remover o registro.");
    } finally {
      setApplicationAction("");
    }
  }

  const skills = getSkills();
  const workMode = getWorkModeText(job.work_mode || job.work_model || job.modality);
  const employmentType = getEmploymentTypeText(job.employment_type || job.contractType || job.type);
  const company = job.company || job.posted_by || "Empresa não informada";
  const seniority = SENIORITY_LABELS[job.seniority] || job.seniority;
  const fromAdzuna = isFromAdzuna(job.source, job.url);

  return (
    <div className="jd-container">
      <div className="jd-header">
        <div className="jd-header-left">
          <div className="jd-company-logo">{company.charAt(0).toUpperCase()}</div>
          <div className="jd-title-section">
            <h1 className="jd-title">{job.title || "Título não informado"}</h1>
            <div className="jd-company-info">
              <span className="jd-company-name">{company}</span>
              {seniority && <span className="jd-rating">{seniority}</span>}
              {job.source && !fromAdzuna && <span className="jd-reviews">Fonte: {job.source}</span>}
              {fromAdzuna && <AdzunaBadge />}
            </div>
          </div>
        </div>
        <div className="jd-header-actions">
          <SaveJobButton job={job} />
          <ShareJobButton job={job} />
          <ReportJobButton job={job} />
        </div>
      </div>

      <div className="jd-tags">
        <span className="jd-tag">📍 {getLocation()}</span>
        <span className="jd-tag">💰 {formatSalary()}</span>
        <span className="jd-tag">🏢 {workMode}</span>
        <span className="jd-tag">⏰ {employmentType}</span>
      </div>

      <div className="jd-section">
        <h3 className="jd-section-title">📋 Dados da vaga</h3>
        <div className="jd-grid">
          <div className="jd-grid-item">
            <span className="jd-grid-label">Tipo de vaga</span>
            <span className="jd-grid-value">{employmentType}</span>
          </div>
          <div className="jd-grid-item">
            <span className="jd-grid-label">Modalidade</span>
            <span className="jd-grid-value">{workMode}</span>
          </div>
          <div className="jd-grid-item">
            <span className="jd-grid-label">Localização</span>
            <span className="jd-grid-value">{getLocation()}</span>
          </div>
          <div className="jd-grid-item">
            <span className="jd-grid-label">Faixa salarial</span>
            <span className="jd-grid-value">{formatSalary()}</span>
          </div>
          {seniority && (
            <div className="jd-grid-item">
              <span className="jd-grid-label">Senioridade</span>
              <span className="jd-grid-value">{seniority}</span>
            </div>
          )}
          {job.posted_at && (
            <div className="jd-grid-item">
              <span className="jd-grid-label">Publicada em</span>
              <span className="jd-grid-value">{formatDate(job.posted_at)}</span>
            </div>
          )}
        </div>
      </div>

      {skills.length > 0 && (
        <div className="jd-section">
          <h3 className="jd-section-title">🛠️ Habilidades</h3>
          <div className="jd-benefits">
            {skills.map((skill, index) => (
              <span key={`${skill}-${index}`} className="jd-benefit-badge">
                {skill}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="jd-section">
        <h3 className="jd-section-title">📝 Descrição da vaga</h3>
        <div className="jd-description">
          {sanitizeJobDescription(job.description)}
        </div>
      </div>

      {portalApply && <PortalApply job={job} />}
      {applyUrl ? (
        <a
          href={applyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="jd-apply-btn"
          onClick={handleApply}
          aria-label={`${applyActionLabel} à vaga ${job.title || ""} em uma nova aba`}
          aria-disabled={submitting}
        >
          <img
            src={applyIcon.src}
            alt=""
            aria-hidden="true"
            className="jd-apply-icon"
          />
          <span>{submitting ? "Registrando..." : applyActionLabel}</span>
        </a>
      ) : portalApply ? null : (
        <>
          <button
            type="button"
            className="jd-apply-btn"
            onClick={handleApply}
            disabled={submitting}
            aria-label={`Registrar candidatura à vaga ${job.title || ""}`}
          >
            <img
              src={applyIcon.src}
              alt=""
              aria-hidden="true"
              className="jd-apply-icon"
            />
            <span>{submitting ? "Enviando..." : "Registrar candidatura"}</span>
          </button>
          <p role="status">
            Link externo não informado para esta vaga. Os detalhes permanecem
            disponíveis no portal.
          </p>
        </>
      )}
      {application?.status === "in_progress" && (
        <section
          className="jd-application-confirmation"
          aria-labelledby="jd-application-confirmation-title"
        >
          <div>
            <h3 id="jd-application-confirmation-title">
              Concluiu sua candidatura?
            </h3>
            <p>
              Você encontrará esta vaga com status Preparada em Minhas
              Candidaturas até confirmar o envio.
            </p>
          </div>
          <div className="jd-application-confirmation__actions">
            <button
              type="button"
              className="jd-application-confirmation__button jd-application-confirmation__button--yes"
              onClick={confirmApplication}
              disabled={Boolean(applicationAction)}
            >
              {applicationAction === "confirm" ? "Salvando..." : "Sim"}
            </button>
            <button
              type="button"
              className="jd-application-confirmation__button"
              onClick={removeApplication}
              disabled={Boolean(applicationAction)}
            >
              {applicationAction === "remove" ? "Removendo..." : "Não"}
            </button>
          </div>
        </section>
      )}
      {application && application.status !== "in_progress" && (
        <section
          className="jd-application-confirmation jd-application-confirmation--success"
          role="status"
        >
          <div>
            <h3>Candidatura registrada</h3>
            <p>
              Esta vaga está em Minhas Candidaturas com status{" "}
              <strong>{applicationStatusLabel(application.status)}</strong>.
            </p>
          </div>
          <Link to="/minhas-candidaturas">Ver Minhas Candidaturas</Link>
        </section>
      )}
    </div>
  );
}

export default JobDetail;