import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "../shared/navigation/router";
import toast from "react-hot-toast";

import { getJobsByUser, changeJobStatusApi, getMyCompanyApi } from "../services/jobs/jobsApi";
import { logoutFromNext } from "../services/auth/authApi.js";
import {
  JOB_ACTION_LABELS,
  JOB_STATUS,
  availableJobActions,
} from "@/app/lib/job-status";

import "../styles/admin/dashboardJobs.css";
import "../styles/admin/company.css";

function getWorkModeDisplay(value) {
  const mode = String(value || "").trim().toLowerCase();
  if (mode === "remote" || mode === "remoto") {
    return { label: "Remoto", badge: "remoto" };
  }
  if (mode === "onsite" || mode === "presencial") {
    return { label: "Presencial", badge: "presencial" };
  }
  if (["hybrid", "hibrido", "híbrido"].includes(mode)) {
    return { label: "Híbrido", badge: "hibrido" };
  }
  return { label: value || "N/A", badge: "" };
}

const ACTION_ICONS = {
  pause: "⏸",
  reactivate: "▶",
  archive: "📦",
  restore: "↩",
};

const ACTION_DONE = {
  pause: "Vaga pausada. Ela saiu da busca.",
  reactivate: "Vaga reativada. Ela voltou para a busca.",
  archive: "Vaga arquivada. Você pode restaurá-la quando quiser.",
  restore: "Vaga restaurada como Pausada. Reative para voltar à busca.",
};

const ARCHIVE_CONFIRM =
  "Arquivar esta vaga? Ela sai da busca e dos links compartilhados. " +
  "Quem salvou ou se candidatou continua vendo no histórico, como \"Vaga encerrada\". " +
  "Você pode restaurar depois.";

const FILTERS = [
  { value: "open", label: "Ativas e pausadas" },
  { value: JOB_STATUS.active, label: "Ativas" },
  { value: JOB_STATUS.paused, label: "Pausadas" },
  { value: JOB_STATUS.archived, label: "Arquivadas" },
  { value: "all", label: "Todas" },
];

function matchesFilter(job, filter) {
  if (filter === "all") return true;
  if (filter === "open") return job.status !== JOB_STATUS.archived;
  return job.status === filter;
}

function DashboardJobs() {
  const navigate = useNavigate();

  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [pendingId, setPendingId] = useState(null);
  const [filter, setFilter] = useState("open");
  const [companyInfo, setCompanyInfo] = useState(undefined);

  // Aviso sobre a empresa (criar uma, ou empresa inativa). Falha em silêncio: o painel funciona sem.
  useEffect(() => {
    let active = true;
    getMyCompanyApi()
      .then((result) => {
        if (active) setCompanyInfo(result);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function loadJobs() {
      setLoading(true);
      setError("");
      try {
        const result = await getJobsByUser({ signal: controller.signal });
        if (active) setJobs(result.data);
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        const message = err?.message || "Não foi possível carregar suas vagas.";
        setError(message);
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    }

    void loadJobs();
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  const handleStatusChange = async (job, action) => {
    if (pendingId !== null) return;
    if (action === "archive" && !window.confirm(ARCHIVE_CONFIRM)) return;

    try {
      setPendingId(job.id);
      const updated = await changeJobStatusApi(job.id, action);
      setJobs((prev) => prev.map((item) => (item.id === job.id ? updated : item)));
      toast.success(ACTION_DONE[action]);
    } catch (err) {
      toast.error(err?.message || "Não foi possível mudar o status da vaga.");
    } finally {
      setPendingId(null);
    }
  };

  const handleLogout = async () => {
    try {
      await logoutFromNext();
      toast.success("Logout realizado com sucesso!");
    } catch {
      toast.error("Não foi possível confirmar o encerramento da sessão.");
    } finally {
      navigate("/login");
    }
  };

  const stats = useMemo(
    () => ({
      total: jobs.length,
      active: jobs.filter((j) => j.status === JOB_STATUS.active).length,
      paused: jobs.filter((j) => j.status === JOB_STATUS.paused).length,
      archived: jobs.filter((j) => j.status === JOB_STATUS.archived).length,
    }),
    [jobs]
  );

  const visibleJobs = useMemo(
    () => jobs.filter((job) => matchesFilter(job, filter)),
    [jobs, filter]
  );

  return (
    <>
      <section className="vn-dashboard-jobs">
        <div className="vn-dashboard-jobs__layout">
          <aside className="vn-dashboard-jobs__sidebar">
            <h2 className="vn-dashboard-jobs__sidebar-title">Dashboard</h2>

            <div className="vn-dashboard-jobs__sidebar-menu">
              <button
                type="button"
                className="vn-dashboard-jobs__sidebar-item active"
              >
                Minhas Vagas
              </button>

              <Link
                to="/empresa"
                className="vn-dashboard-jobs__sidebar-item"
              >
                Minha Empresa
              </Link>

              <Link
                to="/create-job"
                className="vn-dashboard-jobs__sidebar-item"
              >
                Criar Vaga
              </Link>

              <button
                type="button"
                className="vn-dashboard-jobs__sidebar-item"
                onClick={handleLogout}
              >
                Sair
              </button>
            </div>
          </aside>

          <main className="vn-dashboard-jobs__content">
            <div className="vn-dashboard-jobs__content-header">
              <div className="vn-dashboard-jobs__content-text">
                <h1>Minhas Vagas</h1>
                <p>Gerencie suas vagas</p>
              </div>

              <Link
                to="/create-job"
                className="vn-dashboard-jobs__btn-primary"
              >
                + Criar Nova Vaga
              </Link>
            </div>

            {companyInfo && !companyInfo.company && (
              <p className="vn-company-banner" role="note">
                Você ainda não tem uma empresa. <Link to="/empresa">Crie uma</Link> para gerenciar as vagas junto
                com outros recrutadores.
              </p>
            )}
            {companyInfo?.company?.status === "Inativa" && (
              <p className="vn-company-banner vn-company-banner--warning" role="status">
                A empresa {companyInfo.company.name} está inativa: as vagas dela não aparecem na busca.{" "}
                <Link to="/empresa">Ver empresa</Link>
              </p>
            )}

            <section className="vn-dashboard-jobs__stats">
              <div className="vn-dashboard-jobs__stat-card">
                <span className="vn-dashboard-jobs__stat-label">
                  Total de Vagas
                </span>

                <h3 className="vn-dashboard-jobs__stat-number">
                  {stats.total}
                </h3>
              </div>

              <div className="vn-dashboard-jobs__stat-card">
                <span className="vn-dashboard-jobs__stat-label">Ativas</span>

                <h3 className="vn-dashboard-jobs__stat-number text-blue">
                  {stats.active}
                </h3>
              </div>

              <div className="vn-dashboard-jobs__stat-card">
                <span className="vn-dashboard-jobs__stat-label">
                  Pausadas
                </span>

                <h3 className="vn-dashboard-jobs__stat-number text-purple">
                  {stats.paused}
                </h3>
              </div>

              <div className="vn-dashboard-jobs__stat-card">
                <span className="vn-dashboard-jobs__stat-label">
                  Arquivadas
                </span>

                <h3 className="vn-dashboard-jobs__stat-number">
                  {stats.archived}
                </h3>
              </div>
            </section>

            {loading ? (
              <p role="status">Carregando vagas...</p>
            ) : error ? (
              <p className="vn-dashboard-jobs__error" role="alert">{error}</p>
            ) : jobs.length === 0 ? (
              <p role="status">Nenhuma vaga cadastrada ainda.</p>
            ) : (
              <>
                <div className="vn-app-filters">
                  <label>
                    <span>Mostrar</span>
                    <select
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                    >
                      {FILTERS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {visibleJobs.length === 0 ? (
                  <p role="status">Nenhuma vaga com este filtro.</p>
                ) : (
                  <section className="vn-dashboard-jobs__table-wrap">
                    <div className="vn-dashboard-jobs__table vn-dashboard-jobs__table--stack">
                      <table>
                        <thead>
                          <tr>
                            <th>Título</th>
                            <th>Vínculo</th>
                            <th>Cidade</th>
                            <th>Modalidade</th>
                            <th>Status</th>
                            <th>Ações</th>
                          </tr>
                        </thead>

                        <tbody>
                          {visibleJobs.map((job) => {
                            const mode = getWorkModeDisplay(job.work_mode);
                            const busy = pendingId !== null;
                            return (
                              <tr key={job.id}>
                                <td data-label="Título" className="vn-dashboard-jobs__job-title">{job.title}</td>

                                <td data-label="Vínculo">
                                  {job.scope === "company" ? (
                                    <>
                                      <span className="badge badge--empresa">Empresa</span>
                                      {job.responsible_name && (
                                        <span className="vn-dashboard-jobs__responsible">
                                          Responsável: {job.responsible_name}
                                        </span>
                                      )}
                                    </>
                                  ) : (
                                    <span className="badge badge--avulsa">Avulsa</span>
                                  )}
                                  {job.accepts_applications === true && (
                                    <span className="vn-dashboard-jobs__responsible">Recebe candidaturas pelo portal</span>
                                  )}
                                </td>

                                <td data-label="Cidade">
                                  {job.city}
                                  {job.state ? `, ${job.state}` : ""}
                                </td>

                                <td data-label="Modalidade">
                                  <span
                                    className={`badge${mode.badge ? ` badge--${mode.badge}` : ""}`}
                                  >
                                    {mode.label}
                                  </span>
                                </td>

                                <td data-label="Status">
                                  <span
                                    className={`badge badge--${(
                                      job.status || ""
                                    ).toLowerCase()}`}
                                  >
                                    {job.status || "Sem status"}
                                  </span>
                                </td>

                                <td data-label="Ações" className="vn-dashboard-jobs__actions">
                                  <Link
                                    to={`/jobs/${job.id}`}
                                    aria-label="Visualizar vaga"
                                    title="Visualizar"
                                  >
                                    👁
                                  </Link>

                                  <Link
                                    to={`/edit-job/${job.id}`}
                                    aria-label="Editar vaga"
                                    title="Editar"
                                  >
                                    ✏️
                                  </Link>

                                  {availableJobActions(job.status).map((action) => (
                                    <button
                                      key={action}
                                      type="button"
                                      onClick={() => handleStatusChange(job, action)}
                                      disabled={busy}
                                      aria-label={`${JOB_ACTION_LABELS[action]} vaga`}
                                      title={JOB_ACTION_LABELS[action]}
                                    >
                                      {pendingId === job.id ? "…" : ACTION_ICONS[action]}
                                    </button>
                                  ))}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}
              </>
            )}
          </main>
        </div>
      </section>
    </>
  );
}

export default DashboardJobs;