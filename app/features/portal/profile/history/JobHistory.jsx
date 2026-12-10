import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Link } from "../../shared/navigation/router";
import ClosedJobBadge from "../../jobs/ClosedJobBadge";
import {
  clearJobHistoryApi,
  fetchJobHistoryApi,
  setConsentApi,
} from "../../services/jobs/jobsApi.js";
import "../../styles/admin/dashboardJobs.css";
import AdzunaBadge from "@/app/components/AdzunaBadge";
import { isFromAdzuna } from "@/app/lib/adzuna";

/** Card #55: histórico das últimas vagas vistas, com limpar e consentimento. */
export default function JobHistory() {
  const [views, setViews] = useState([]);
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchJobHistoryApi({ signal: controller.signal })
      .then((data) => {
        setViews(data.views);
        setEnabled(data.enabled);
        setError("");
      })
      .catch((loadError) => {
        if (loadError?.name === "AbortError") return;
        const message = loadError.message || "Erro ao carregar o histórico.";
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function reload() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  async function toggleHistory() {
    if (busy) return;
    const next = !enabled;
    if (
      !next &&
      views.length > 0 &&
      !window.confirm("Desativar o histórico também apaga as vagas já registradas. Continuar?")
    ) {
      return;
    }
    setBusy("consent");
    try {
      await setConsentApi("history", next);
      setEnabled(next);
      if (!next) setViews([]);
      toast.success(
        next
          ? "Histórico ativado. As próximas vagas que você abrir aparecerão aqui."
          : "Histórico desativado e apagado.",
      );
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível salvar sua preferência.");
    } finally {
      setBusy("");
    }
  }

  async function clearHistory() {
    if (busy || views.length === 0) return;
    if (!window.confirm("Apagar todo o seu histórico de vagas vistas?")) return;
    setBusy("clear");
    try {
      await clearJobHistoryApi();
      setViews([]);
      toast.success("Histórico apagado.");
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível limpar o histórico.");
    } finally {
      setBusy("");
    }
  }

  function formatDateTime(value) {
    if (!value) return "-";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
      ? "-"
      : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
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
                to="/historico"
                className="vn-dashboard-jobs__sidebar-item active"
                aria-current="page"
              >
                Vagas Vistas
              </Link>
            </nav>
          </aside>

          <main className="vn-dashboard-jobs__content">
            <div className="vn-dashboard-jobs__content-header">
              <div className="vn-dashboard-jobs__content-text">
                <h1>Vagas Vistas</h1>
                <p>As últimas vagas que você abriu, da mais recente para a mais antiga.</p>
              </div>
            </div>

            {loading ? (
              <p className="vn-applications__message" role="status">
                Carregando histórico...
              </p>
            ) : error ? (
              <div className="vn-dashboard-jobs__error" role="alert">
                <p>{error}</p>
                <button type="button" className="vn-applications__action" onClick={reload}>
                  Tentar novamente
                </button>
              </div>
            ) : (
              <>
                <div className="vn-history__consent">
                  <label className="vn-history__switch">
                    <input
                      type="checkbox"
                      checked={enabled}
                      onChange={toggleHistory}
                      disabled={busy !== ""}
                    />
                    <span>
                      <strong>Guardar meu histórico de vagas vistas</strong>
                      <small>
                        Opcional. Quando ligado, registramos as vagas que você abre para
                        você encontrá-las depois. Desligar apaga o que já foi guardado.
                      </small>
                    </span>
                  </label>
                  {views.length > 0 && (
                    <button
                      type="button"
                      className="vn-applications__action"
                      onClick={clearHistory}
                      disabled={busy !== ""}
                    >
                      {busy === "clear" ? "Apagando..." : "Limpar histórico"}
                    </button>
                  )}
                </div>

                {views.length === 0 ? (
                  <div className="vn-applications__empty">
                    <p>
                      {enabled
                        ? "Nenhuma vaga vista ainda. Abra uma vaga e ela aparecerá aqui."
                        : "O histórico está desligado, por isso nenhuma vaga é registrada."}
                    </p>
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
                            <th>Última visita</th>
                            <th>Visitas</th>
                          </tr>
                        </thead>
                        <tbody>
                          {views.map((view) => (
                            <tr key={view.id}>
                              <td>
                                {view.job_closed ? (
                                  <>
                                    {view.title} <ClosedJobBadge />
                                  </>
                                ) : (
                                  <Link to={`/jobs/${encodeURIComponent(view.job_id)}`}>
                                    {view.title}
                                  </Link>
                                )}
                              </td>
                              <td>
                                {view.company}
                                {isFromAdzuna(null, view.apply_url) && <div><AdzunaBadge /></div>}
                              </td>
                              <td>{view.location || "Não informada"}</td>
                              <td>{formatDateTime(view.last_viewed_at)}</td>
                              <td>{view.view_count}</td>
                            </tr>
                          ))}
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
