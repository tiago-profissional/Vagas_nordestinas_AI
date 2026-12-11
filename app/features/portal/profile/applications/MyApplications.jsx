import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import {
  APPLICATION_NOTE_MAX,
  APPLICATION_STATUSES,
  APPLICATION_STATUS_LABELS,
  applicationStatusLabel,
  nextApplicationStatuses,
} from "@/app/lib/application-status";
import { Link } from "../../shared/navigation/router";
import ClosedJobBadge from "../../jobs/ClosedJobBadge";
import {
  deleteApplicationApi,
  fetchApplicationDetailApi,
  fetchMyApplicationsApi,
  patchApplicationApi,
} from "../../services/jobs/jobsApi.js";
import "../../styles/admin/dashboardJobs.css";
import "../../styles/jobs/portalApply.css";
import AdzunaBadge from "@/app/components/AdzunaBadge";
import { isFromAdzuna } from "@/app/lib/adzuna";

const SORTS = {
  recent: { label: "Atualizadas recentemente", compare: (a, b) => time(b.updated_at) - time(a.updated_at) },
  oldest: { label: "Mais antigas primeiro", compare: (a, b) => time(a.created_at) - time(b.created_at) },
  company: { label: "Empresa (A–Z)", compare: (a, b) => String(a.company).localeCompare(String(b.company), "pt-BR") },
};

function time(value) {
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
}

/** A empresa ainda tem uma cópia dos dados enviados por este registro? */
function hasLiveSharedData(application) {
  return Boolean(application?.shared) && !application.shared.withdrawn_at;
}

function formatDate(value) {
  const t = time(value);
  return t ? new Date(t).toLocaleDateString("pt-BR") : "-";
}

function formatDateTime(value) {
  const t = time(value);
  return t ? new Date(t).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "-";
}

export function StatusBadge({ status }) {
  return (
    <span className={`vn-app-status vn-app-status--${status}`}>
      {applicationStatusLabel(status)}
    </span>
  );
}

/** Card #56: candidaturas com 7 estados, filtro, ordenação, linha do tempo e nota. */
export default function MinhasCandidaturas() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [pendingId, setPendingId] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [sortKey, setSortKey] = useState("recent");
  // Painel aberto: { id, events, loading, note }
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    let active = true;
    fetchMyApplicationsApi()
      .then((items) => {
        if (!active) return;
        setApplications(items);
        setError("");
      })
      .catch((loadError) => {
        if (!active) return;
        const message = loadError.message || "Erro ao carregar candidaturas.";
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  const counts = useMemo(() => {
    const result = {};
    for (const item of applications) result[item.status] = (result[item.status] || 0) + 1;
    return result;
  }, [applications]);

  const visible = useMemo(
    () =>
      applications
        .filter((item) => statusFilter === "all" || item.status === statusFilter)
        .sort(SORTS[sortKey].compare),
    [applications, statusFilter, sortKey],
  );

  function replaceApplication(updated) {
    setApplications((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  }

  async function openDetail(application) {
    if (detail?.id === application.id) {
      setDetail(null);
      return;
    }
    setDetail({ id: application.id, events: [], loading: true, note: application.personal_note || "" });
    try {
      const data = await fetchApplicationDetailApi(application.id);
      setDetail((current) =>
        current?.id === application.id
          ? { id: application.id, events: data.events, loading: false, note: data.application.personal_note || "" }
          : current,
      );
    } catch (detailError) {
      toast.error(detailError.message || "Não foi possível abrir o histórico.");
      setDetail((current) => (current?.id === application.id ? null : current));
    }
  }

  async function applyChange(application, changes, successMessage) {
    if (pendingId !== null) return;
    setPendingId(application.id);
    try {
      const data = await patchApplicationApi(application.id, changes);
      replaceApplication(data.application);
      setDetail((current) =>
        current?.id === application.id
          ? { ...current, events: data.events || current.events, note: data.application.personal_note || "" }
          : current,
      );
      toast.success(data.shared_data_erased ? "Candidatura retirada. Os dados enviados à empresa foram apagados." : successMessage);
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível atualizar a candidatura.");
    } finally {
      setPendingId(null);
    }
  }

  function changeStatus(application, status) {
    if (!status) return;
    if (status === "withdrawn") {
      const message = hasLiveSharedData(application)
        ? "Retirar esta candidatura? Os dados que você enviou à empresa serão apagados e ela perde o acesso na hora. Essa mudança não pode ser desfeita."
        : "Retirar esta candidatura? Essa mudança não pode ser desfeita.";
      if (!window.confirm(message)) return;
    }
    applyChange(application, { status }, `Status atualizado para ${applicationStatusLabel(status)}.`);
  }

  async function removeApplication(application) {
    if (pendingId !== null) return;
    const message = hasLiveSharedData(application)
      ? "Excluir este registro e o histórico dele? Isso também APAGA os dados que você enviou à empresa, e ela perde o acesso na hora. Depois, se quiser, você pode se candidatar de novo, com uma nova autorização."
      : "Excluir este registro e o histórico dele?";
    if (!window.confirm(message)) return;
    setPendingId(application.id);
    try {
      const result = await deleteApplicationApi(application.id);
      setApplications((current) => current.filter((item) => item.id !== application.id));
      setDetail((current) => (current?.id === application.id ? null : current));
      toast.success(result?.shared_data_deleted ? "Registro excluído. Os dados enviados à empresa foram apagados." : "Registro excluído.");
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível excluir o registro.");
    } finally {
      setPendingId(null);
    }
  }

  return (
    <>
      <section className="vn-dashboard-jobs">
        <div className="vn-dashboard-jobs__layout">
          <aside className="vn-dashboard-jobs__sidebar">
            <h2 className="vn-dashboard-jobs__sidebar-title">Meu Perfil</h2>
            <div className="vn-dashboard-jobs__sidebar-menu">
              <Link to="/profile" className="vn-dashboard-jobs__sidebar-item">
                Informações Pessoais
              </Link>
              <button
                type="button"
                className="vn-dashboard-jobs__sidebar-item active"
                aria-current="page"
              >
                Minhas Candidaturas
              </button>
              <Link to="/vagas-salvas" className="vn-dashboard-jobs__sidebar-item">
                Vagas Salvas
              </Link>
              <Link to="/historico" className="vn-dashboard-jobs__sidebar-item">
                Vagas Vistas
              </Link>
            </div>
          </aside>

          <main className="vn-dashboard-jobs__content">
            <div className="vn-dashboard-jobs__content-header">
              <div className="vn-dashboard-jobs__content-text">
                <h1>Minhas Candidaturas</h1>
                <p>Registre e acompanhe o andamento de cada processo seletivo.</p>
              </div>
            </div>

            {loading ? (
              <p className="vn-applications__message" role="status">
                Carregando candidaturas...
              </p>
            ) : error ? (
              <div className="vn-dashboard-jobs__error" role="alert">
                <p>{error}</p>
                <button type="button" className="vn-applications__action" onClick={reload}>
                  Tentar novamente
                </button>
              </div>
            ) : applications.length === 0 ? (
              <div className="vn-applications__empty">
                <p>Você ainda não está acompanhando candidaturas.</p>
                <Link to="/">Explorar vagas disponíveis</Link>
              </div>
            ) : (
              <>
                <div className="vn-app-filters">
                  <label>
                    <span>Status</span>
                    <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
                      <option value="all">Todos ({applications.length})</option>
                      {APPLICATION_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {APPLICATION_STATUS_LABELS[status]} ({counts[status] || 0})
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Ordenar por</span>
                    <select value={sortKey} onChange={(event) => setSortKey(event.target.value)}>
                      {Object.entries(SORTS).map(([key, sort]) => (
                        <option key={key} value={key}>{sort.label}</option>
                      ))}
                    </select>
                  </label>
                </div>

                {visible.length === 0 ? (
                  <div className="vn-applications__empty">
                    <p>Nenhuma candidatura com este status.</p>
                  </div>
                ) : (
                  <ul className="vn-app-list">
                    {visible.map((application) => {
                      const options = nextApplicationStatuses(application.status);
                      const open = detail?.id === application.id;
                      const busy = pendingId !== null;
                      return (
                        <li key={application.id} className="vn-app-card">
                          <div className="vn-app-card__head">
                            <div>
                              <h2>
                                {application.apply_url && !application.job_closed ? (
                                  <a href={application.apply_url} target="_blank" rel="noopener noreferrer">
                                    {application.title}
                                  </a>
                                ) : (
                                  application.title
                                )}
                                {application.job_closed && (
                                  <>
                                    {" "}
                                    <ClosedJobBadge />
                                  </>
                                )}
                              </h2>
                              <p>
                                {application.company} · {application.location || "Local não informado"} ·
                                {" "}desde {formatDate(application.created_at)}
                              </p>
                              {isFromAdzuna(null, application.apply_url) && <AdzunaBadge />}
                              {application.shared && (
                                <p className="vn-app-card__shared">
                                  {application.shared.withdrawn_at
                                    ? `Os dados enviados à empresa foram apagados em ${formatDate(application.shared.withdrawn_at)}.`
                                    : `Enviada à empresa pelo portal em ${formatDate(application.shared.shared_at)}. Ela tem uma cópia dos dados que você autorizou; retirar a candidatura ou excluir o registro apaga essa cópia.`}
                                </p>
                              )}
                            </div>
                            <StatusBadge status={application.status} />
                          </div>

                          <div className="vn-app-card__actions">
                            {options.length > 0 ? (
                              <label className="vn-app-card__change">
                                <span>Mudar status</span>
                                <select
                                  value=""
                                  disabled={busy}
                                  onChange={(event) => changeStatus(application, event.target.value)}
                                >
                                  <option value="">Escolher…</option>
                                  {options.map((status) => (
                                    <option key={status} value={status}>
                                      {APPLICATION_STATUS_LABELS[status]}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            ) : (
                              <span className="vn-app-card__final">Processo encerrado</span>
                            )}
                            {options.includes("withdrawn") && (
                              <button
                                type="button"
                                className="vn-applications__action"
                                disabled={busy}
                                onClick={() => changeStatus(application, "withdrawn")}
                              >
                                Retirar candidatura
                              </button>
                            )}
                            <button
                              type="button"
                              className="vn-applications__action"
                              aria-expanded={open}
                              onClick={() => openDetail(application)}
                            >
                              {open ? "Fechar histórico" : "Histórico e nota"}
                            </button>
                            <button
                              type="button"
                              className="vn-applications__action"
                              disabled={busy}
                              onClick={() => removeApplication(application)}
                            >
                              Excluir registro
                            </button>
                          </div>

                          {open && (
                            <div className="vn-app-detail">
                              <div>
                                <h3>Linha do tempo</h3>
                                {detail.loading ? (
                                  <p role="status">Carregando…</p>
                                ) : detail.events.length === 0 ? (
                                  <p>Nenhuma mudança registrada ainda.</p>
                                ) : (
                                  <ol className="vn-app-timeline">
                                    {detail.events.map((event) => (
                                      <li key={event.id}>
                                        <strong>{applicationStatusLabel(event.to_status)}</strong>
                                        <span>{formatDateTime(event.created_at)}</span>
                                      </li>
                                    ))}
                                  </ol>
                                )}
                              </div>
                              <form
                                onSubmit={(event) => {
                                  event.preventDefault();
                                  applyChange(application, { note: detail.note }, "Nota salva.");
                                }}
                              >
                                <label>
                                  <h3>Nota pessoal (só você vê)</h3>
                                  <textarea
                                    rows={4}
                                    maxLength={APPLICATION_NOTE_MAX}
                                    value={detail.note}
                                    onChange={(event) =>
                                      setDetail((current) => ({ ...current, note: event.target.value }))
                                    }
                                  />
                                </label>
                                <button
                                  type="submit"
                                  className="vn-applications__action vn-applications__action--confirm"
                                  disabled={busy || detail.loading}
                                >
                                  Salvar nota
                                </button>
                              </form>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </main>
        </div>
      </section>
    </>
  );
}
