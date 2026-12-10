import { useEffect, useState } from "react";
import { Link } from "../../shared/navigation/router";
import toast from "react-hot-toast";
import {
  fetchSavedJobsApi,
  removeSavedJobApi,
} from "../../services/jobs/jobsApi.js";
import "../../styles/admin/dashboardJobs.css";
import AdzunaBadge from "@/app/components/AdzunaBadge";
import ClosedJobBadge from "../../jobs/ClosedJobBadge";
import { isFromAdzuna } from "@/app/lib/adzuna";

/** Card #52: lista de vagas salvas (favoritos) do candidato. */
export default function SavedJobs() {
  const [savedJobs, setSavedJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState(null);

  // reloadKey muda no "Tentar novamente" e dispara o efeito de novo.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchSavedJobsApi({ signal: controller.signal })
      .then((items) => {
        setSavedJobs(items);
        setError("");
      })
      .catch((loadError) => {
        if (loadError?.name === "AbortError") return;
        const message = loadError.message || "Erro ao carregar vagas salvas.";
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function loadSavedJobs() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  async function removeSavedJob(savedJob) {
    if (pendingId !== null) return;
    setPendingId(savedJob.id);
    try {
      await removeSavedJobApi(savedJob.id);
      setSavedJobs((current) => current.filter((item) => item.id !== savedJob.id));
      toast.success("Vaga removida das salvas.");
    } catch (actionError) {
      if (actionError?.status === 404) {
        setSavedJobs((current) => current.filter((item) => item.id !== savedJob.id));
      } else {
        toast.error(actionError.message || "Não foi possível remover a vaga.");
      }
    } finally {
      setPendingId(null);
    }
  }

  function formatDate(dateString) {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString("pt-BR");
  }

  return (
    <>
      <section className="vn-dashboard-jobs">
        <div className="vn-dashboard-jobs__layout">
          <aside className="vn-dashboard-jobs__sidebar">
            <h2 className="vn-dashboard-jobs__sidebar-title">Meu Perfil</h2>
            <nav className="vn-dashboard-jobs__sidebar-menu" aria-label="Seções do perfil">
              <Link to="/profile" className="vn-dashboard-jobs__sidebar-item">
                Informações Pessoais
              </Link>
              <Link to="/minhas-candidaturas" className="vn-dashboard-jobs__sidebar-item">
                Minhas Candidaturas
              </Link>
              <Link
                to="/vagas-salvas"
                className="vn-dashboard-jobs__sidebar-item active"
                aria-current="page"
              >
                Vagas Salvas
              </Link>
            </nav>
          </aside>

          <main className="vn-dashboard-jobs__content">
            <div className="vn-dashboard-jobs__content-header">
              <div className="vn-dashboard-jobs__content-text">
                <h1>Vagas Salvas</h1>
                <p>As vagas que você marcou para ver depois.</p>
              </div>
            </div>

            {loading ? (
              <p className="vn-applications__message" role="status">
                Carregando vagas salvas...
              </p>
            ) : error ? (
              <div className="vn-dashboard-jobs__error" role="alert">
                <p>{error}</p>
                <button
                  type="button"
                  className="vn-applications__action"
                  onClick={loadSavedJobs}
                >
                  Tentar novamente
                </button>
              </div>
            ) : savedJobs.length === 0 ? (
              <div className="vn-applications__empty">
                <p>Você ainda não salvou nenhuma vaga.</p>
                <p>Abra uma vaga e use o botão “Salvar vaga”.</p>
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
                        <th>Salva em</th>
                        <th>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {savedJobs.map((savedJob) => (
                        <tr key={savedJob.id}>
                          <td>
                            {savedJob.job_closed ? (
                              <>
                                {savedJob.title} <ClosedJobBadge />
                              </>
                            ) : (
                              <Link to={`/jobs/${encodeURIComponent(savedJob.job_id)}`}>
                                {savedJob.title}
                              </Link>
                            )}
                          </td>
                          <td>
                            {savedJob.company}
                            {isFromAdzuna(null, savedJob.apply_url) && <div><AdzunaBadge /></div>}
                          </td>
                          <td>{savedJob.location || "Não informada"}</td>
                          <td>{formatDate(savedJob.created_at)}</td>
                          <td>
                            <div className="vn-applications__actions">
                              {savedJob.apply_url && !savedJob.job_closed && (
                                <a
                                  className="vn-applications__action vn-applications__action--confirm"
                                  href={savedJob.apply_url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Abrir o link de candidatura da vaga ${savedJob.title} em uma nova aba`}
                                >
                                  Candidatar-se
                                </a>
                              )}
                              <button
                                type="button"
                                className="vn-applications__action"
                                onClick={() => removeSavedJob(savedJob)}
                                disabled={pendingId !== null}
                              >
                                {pendingId === savedJob.id ? "Removendo..." : "Remover"}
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
