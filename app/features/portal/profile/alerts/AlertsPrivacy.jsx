import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { MAX_ALERTS_PER_USER, validateAlertInput } from "@/app/lib/job-alert-rules";
import { Link } from "../../shared/navigation/router";
import {
  createJobAlertApi,
  deleteJobAlertApi,
  fetchConsentsApi,
  fetchJobAlertsApi,
  setConsentApi,
  updateJobAlertApi,
} from "../../services/jobs/jobsApi.js";
import "../../styles/admin/dashboardJobs.css";

const CONSENTS = [
  {
    type: "alerts",
    title: "Receber alertas de vagas por e-mail",
    text: "Usamos seu e-mail e os filtros salvos para avisar sobre vagas novas. Desligar pausa todos os alertas.",
  },
  {
    type: "recommendations",
    title: "Usar meus dados em recomendações e IA",
    text: "Permite usar perfil e atividade para sugerir vagas. Opcional e separado dos Termos de Uso.",
  },
  {
    type: "resume_ai",
    title: "Usar inteligência artificial no meu currículo",
    text: "Permite enviar o currículo ao Google Gemini para análise, otimização e carta. Desligar impede novos envios.",
  },
];

const WORK_MODELS = { remote: "Remoto", hybrid: "Híbrido", onsite: "Presencial" };
const SENIORITIES = { estagio: "Estágio", junior: "Júnior", pleno: "Pleno", senior: "Sênior", especialista: "Especialista" };
const FREQUENCIES = { daily: "Diário", weekly: "Semanal" };

const EMPTY_FORM = { name: "", keywords: "", location: "", work_model: "", seniority: "", min_salary: "", frequency: "weekly" };

function formatDate(value) {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime())
    ? date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "";
}

function describe(alert) {
  return [
    alert.keywords && `palavras: ${alert.keywords}`,
    alert.location && `local: ${alert.location}`,
    alert.work_model && WORK_MODELS[alert.work_model],
    alert.seniority && SENIORITIES[alert.seniority],
    alert.min_salary !== null && `a partir de R$ ${Number(alert.min_salary).toLocaleString("pt-BR")}`,
  ].filter(Boolean).join(" · ");
}

/** Card #57: alertas de vagas e consentimentos (LGPD), separados e revogáveis. */
export default function AlertsPrivacy() {
  const [consents, setConsents] = useState(null);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchConsentsApi({ signal: controller.signal }), fetchJobAlertsApi({ signal: controller.signal })])
      .then(([consentData, alertData]) => {
        setConsents(consentData);
        setAlerts(alertData);
        setError("");
      })
      .catch((loadError) => {
        if (loadError?.name !== "AbortError") setError(loadError.message || "Erro ao carregar.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  async function run(action, success) {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      if (success) toast.success(success);
    } catch (actionError) {
      toast.error(actionError.message || "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  function toggleConsent(type, granted) {
    run(async () => {
      setConsents(await setConsentApi(type, granted));
      if (type === "alerts" && !granted) setAlerts((list) => list.map((item) => ({ ...item, active: false })));
    }, granted ? "Consentimento registrado." : "Consentimento revogado.");
  }

  function submit(event) {
    event.preventDefault();
    const payload = { ...form, min_salary: form.min_salary === "" ? null : Number(form.min_salary) };
    const check = validateAlertInput(payload);
    if (!check.ok) {
      toast.error(check.message);
      return;
    }
    run(async () => {
      const created = await createJobAlertApi(check.value);
      setAlerts((list) => [created, ...list]);
      setForm(EMPTY_FORM);
      toast.success(created.active ? "Alerta criado e ativo." : "Alerta salvo, pausado: autorize os alertas em Privacidade.");
    });
  }

  function update(field) {
    return (event) => setForm((current) => ({ ...current, [field]: event.target.value }));
  }

  return (
    <>
      <section className="vn-dashboard-jobs">
        <div className="vn-dashboard-jobs__layout">
          <aside className="vn-dashboard-jobs__sidebar">
            <h2 className="vn-dashboard-jobs__sidebar-title">Meu Perfil</h2>
            <nav className="vn-dashboard-jobs__sidebar-menu" aria-label="Seções do perfil">
              <Link to="/profile" className="vn-dashboard-jobs__sidebar-item">Informações Pessoais</Link>
              <Link to="/minhas-candidaturas" className="vn-dashboard-jobs__sidebar-item">Minhas Candidaturas</Link>
              <Link to="/alertas" className="vn-dashboard-jobs__sidebar-item active" aria-current="page">Alertas e Privacidade</Link>
            </nav>
          </aside>

          <main className="vn-dashboard-jobs__content">
            <div className="vn-dashboard-jobs__content-header">
              <div className="vn-dashboard-jobs__content-text">
                <h1>Alertas e Privacidade</h1>
                <p>Escolha o que quer receber e como seus dados podem ser usados.</p>
              </div>
            </div>

            {loading ? (
              <p className="vn-applications__message" role="status">Carregando...</p>
            ) : error ? (
              <div className="vn-dashboard-jobs__error" role="alert">
                <p>{error}</p>
                <button type="button" className="vn-applications__action" onClick={() => { setLoading(true); setReloadKey((k) => k + 1); }}>
                  Tentar novamente
                </button>
              </div>
            ) : (
              <>
                <h2>Privacidade</h2>
                {CONSENTS.map((item) => {
                  const state = consents?.[item.type];
                  return (
                    <div className="vn-history__consent" key={item.type}>
                      <label className="vn-history__switch">
                        <input
                          type="checkbox"
                          checked={Boolean(state?.granted)}
                          disabled={busy}
                          onChange={(event) => toggleConsent(item.type, event.target.checked)}
                        />
                        <span>
                          <strong>{item.title}</strong>
                          <small>{item.text}</small>
                          {state?.updated_at && (
                            <small>{state.granted ? "Autorizado" : "Revogado"} em {formatDate(state.updated_at)}</small>
                          )}
                        </span>
                      </label>
                    </div>
                  );
                })}

                <h2>Meus alertas ({alerts.length}/{MAX_ALERTS_PER_USER})</h2>
                {alerts.length === 0 ? (
                  <div className="vn-applications__empty"><p>Nenhum alerta ainda. Crie o primeiro abaixo.</p></div>
                ) : (
                  <ul className="vn-app-list">
                    {alerts.map((alert) => (
                      <li className="vn-app-card" key={alert.id}>
                        <div className="vn-app-card__head">
                          <div>
                            <h2>{alert.name}</h2>
                            <p>{describe(alert)} · {FREQUENCIES[alert.frequency]} por e-mail</p>
                          </div>
                          <strong>{alert.active ? "Ativo" : "Pausado"}</strong>
                        </div>
                        <div className="vn-app-card__actions">
                          <button
                            type="button"
                            className="vn-applications__action"
                            disabled={busy}
                            onClick={() => run(async () => {
                              const updated = await updateJobAlertApi(alert.id, { active: !alert.active });
                              setAlerts((list) => list.map((item) => (item.id === updated.id ? updated : item)));
                            }, alert.active ? "Alerta pausado." : "Alerta ativado.")}
                          >
                            {alert.active ? "Pausar" : "Ativar"}
                          </button>
                          <button
                            type="button"
                            className="vn-applications__action"
                            disabled={busy}
                            onClick={() => {
                              if (!window.confirm(`Excluir o alerta “${alert.name}”?`)) return;
                              run(async () => {
                                await deleteJobAlertApi(alert.id);
                                setAlerts((list) => list.filter((item) => item.id !== alert.id));
                              }, "Alerta excluído.");
                            }}
                          >
                            Excluir
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                {alerts.length < MAX_ALERTS_PER_USER && (
                  <form className="vn-alert-form" onSubmit={submit}>
                    <h2>Novo alerta</h2>
                    <label>Nome<input value={form.name} onChange={update("name")} maxLength={120} required /></label>
                    <label>Palavras-chave (separe por vírgula)<input value={form.keywords} onChange={update("keywords")} maxLength={255} /></label>
                    <label>Cidade ou UF<input value={form.location} onChange={update("location")} maxLength={255} /></label>
                    <label>Modalidade
                      <select value={form.work_model} onChange={update("work_model")}>
                        <option value="">Qualquer</option>
                        {Object.entries(WORK_MODELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label>Senioridade
                      <select value={form.seniority} onChange={update("seniority")}>
                        <option value="">Qualquer</option>
                        {Object.entries(SENIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <label>Salário mínimo (R$ por mês)<input type="number" min="0" max="1000000" step="100" value={form.min_salary} onChange={update("min_salary")} /></label>
                    <label>Frequência
                      <select value={form.frequency} onChange={update("frequency")}>
                        {Object.entries(FREQUENCIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                      </select>
                    </label>
                    <button type="submit" className="vn-applications__action vn-applications__action--confirm" disabled={busy}>
                      Criar alerta
                    </button>
                    <p>O envio por e-mail ainda não está ligado: por enquanto guardamos suas preferências.</p>
                  </form>
                )}
              </>
            )}
          </main>
        </div>
      </section>
    </>
  );
}
