import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "../shared/navigation/router";
import toast from "react-hot-toast";

import Header from "../shared/Headers";
import { getJobsByUser, deleteJob } from "../services/jobs/jobsApi";
import { logoutFromNext } from "../services/auth/authApi.js";

import "../styles/admin/dashboardJobs.css";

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

function DashboardJobs() {
  const navigate = useNavigate();

  const [jobs, setJobs] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);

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

  const handleDelete = async (id) => {
    const confirmDelete = window.confirm("Deseja deletar esta vaga?");
    if (!confirmDelete) return;

    const loadingToast = toast.loading("Deletando vaga...");

    try {
      setDeletingId(id);
      const data = await deleteJob(id);
      if (!data?.success) {
        throw new Error(data?.message || "Falha ao deletar vaga.");
      }
      setJobs((prev) => prev.filter((job) => job.id !== id));
      toast.dismiss(loadingToast);
      toast.success("Vaga deletada com sucesso!");
    } catch (err) {
      toast.dismiss(loadingToast);
      toast.error(err?.message || "Erro ao deletar vaga.");
    } finally {
      setDeletingId(null);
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
      active: jobs.filter((j) => j.status === "Ativa").length,
      published: jobs.filter((j) => j.status === "Publicada").length,
      draft: jobs.filter((j) => j.status === "Rascunho").length,
    }),
    [jobs]
  );

  return (
    <>
      <Header />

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
                  Publicadas
                </span>

                <h3 className="vn-dashboard-jobs__stat-number text-blue">
                  {stats.published}
                </h3>
              </div>

              <div className="vn-dashboard-jobs__stat-card">
                <span className="vn-dashboard-jobs__stat-label">
                  Rascunhos
                </span>

                <h3 className="vn-dashboard-jobs__stat-number text-purple">
                  {stats.draft}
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
              <section className="vn-dashboard-jobs__table-wrap">
                <div className="vn-dashboard-jobs__table">
                  <table>
                    <thead>
                      <tr>
                        <th>Título</th>
                        <th>Cidade</th>
                        <th>Modalidade</th>
                        <th>Status</th>
                        <th>Ações</th>
                      </tr>
                    </thead>

                    <tbody>
                      {jobs.map((job) => {
                        const mode = getWorkModeDisplay(job.work_mode);
                        return (
                          <tr key={job.id}>
                            <td>{job.title}</td>

                            <td>
                              {job.city}
                              {job.state ? `, ${job.state}` : ""}
                            </td>

                            <td>
                              <span
                                className={`badge${mode.badge ? ` badge--${mode.badge}` : ""}`}
                              >
                                {mode.label}
                              </span>
                            </td>

                            <td>
                              <span
                                className={`badge badge--${(
                                  job.status || ""
                                ).toLowerCase()}`}
                              >
                                {job.status || "Sem status"}
                              </span>
                            </td>

                            <td className="vn-dashboard-jobs__actions">
                              <Link
                                to={`/jobs/${job.id}`}
                                aria-label="Visualizar vaga"
                              >
                                👁
                              </Link>

                              <Link
                                to={`/edit-job/${job.id}`}
                                aria-label="Editar vaga"
                              >
                                ✏️
                              </Link>

                              <button
                                type="button"
                                onClick={() => handleDelete(job.id)}
                                disabled={deletingId === job.id}
                                aria-label="Deletar vaga"
                              >
                                {deletingId === job.id ? "…" : "🗑"}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </main>
        </div>
      </section>
    </>
  );
}

export default DashboardJobs;