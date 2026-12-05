import { useCallback, useEffect, useState } from "react";
import { Link } from "../../shared/navigation/router";
import toast from "react-hot-toast";
import Headers from "../../shared/Headers";
import {
  deleteApplicationApi,
  fetchMyApplicationsApi,
  updateApplicationStatusApi,
} from "../../services/jobs/jobsApi.js";
import "../../styles/admin/dashboardJobs.css";

export default function MinhasCandidaturas() {
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState(null);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setApplications(await fetchMyApplicationsApi());
    } catch (loadError) {
      const message = loadError.message || "Erro ao carregar candidaturas.";
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  async function confirmApplication(application) {
    if (pendingId !== null) return;
    setPendingId(application.id);
    try {
      const updated = await updateApplicationStatusApi(application.id, "applied");
      setApplications((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
      toast.success("Candidatura confirmada.");
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível confirmar a candidatura.");
    } finally {
      setPendingId(null);
    }
  }

  async function removeApplication(application) {
    if (pendingId !== null) return;
    setPendingId(application.id);
    try {
      await deleteApplicationApi(application.id);
      setApplications((current) =>
        current.filter((item) => item.id !== application.id),
      );
      toast.success("Candidatura removida.");
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível remover a candidatura.");
    } finally {
      setPendingId(null);
    }
  }

  function formatDate(dateString) {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString("pt-BR");
  }

  function statusLabel(status) {
    return status === "applied" ? "Confirmada" : "Em andamento";
  }

  return (
    <>
      <Headers />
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
                <p>Acompanhe o estado dos seus processos seletivos.</p>
              </div>
            </div>

            {loading ? (
              <p className="vn-applications__message" role="status">
                Carregando candidaturas...
              </p>
            ) : error ? (
              <div className="vn-dashboard-jobs__error" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  className="vn-applications__action"
                  onClick={loadApplications}
                >
                  Tentar novamente
                </button>
              </div>
            ) : applications.length === 0 ? (
              <div className="vn-applications__empty">
                <p>Você ainda não está acompanhando candidaturas.</p>
                <Link to="/">Explorar vagas disponíveis</Link>
              </div>
            ) : (
              <section className="vn-dashboard-jobs__table-wrap">
                <div className="vn-dashboard-jobs__table vn-applications__table">
                  <table>
                    <thead>
                      <tr>
                        <th>Vaga</th>
                        <th>Empresa</th>
                        <th>Localização</th>
                        <th>Data</th>
                        <th>Status</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {applications.map((application) => (
                        <tr key={application.id}>
                          <td>
                            {application.apply_url ? (
                              <a
                                href={application.apply_url}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {application.title}
                              </a>
                            ) : (
                              <strong>{application.title}</strong>
                            )}
                          </td>
                          <td>{application.company}</td>
                          <td>{application.location || "Não informada"}</td>
                          <td>{formatDate(application.created_at)}</td>
                          <td>
                            <span
                              className={`badge ${
                                application.status === "applied"
                                  ? "badge--ativa"
                                  : "badge--rascunho"
                              }`}
                            >
                              {statusLabel(application.status)}
                            </span>
                          </td>
                          <td>
                            <div className="vn-applications__actions">
                              {application.status === "in_progress" && (
                                <button
                                  type="button"
                                  className="vn-applications__action vn-applications__action--confirm"
                                  onClick={() => confirmApplication(application)}
                                  disabled={pendingId !== null}
                                >
                                  {pendingId === application.id
                                    ? "Salvando..."
                                    : "Confirmar"}
                                </button>
                              )}
                              <button
                                type="button"
                                className="vn-applications__action"
                                onClick={() => removeApplication(application)}
                                disabled={pendingId !== null}
                              >
                                {pendingId === application.id
                                  ? "Processando..."
                                  : "Remover"}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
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
