import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "../shared/navigation/router";
import toast from "react-hot-toast";

import {
  addCompanyMemberApi,
  attachJobsToCompanyApi,
  createCompanyApi,
  getJobsByUser,
  getMyCompanyApi,
  leaveCompanyApi,
  removeCompanyMemberApi,
  setCompanyStatusApi,
  transferCompanyApi,
  updateCompanyApi,
} from "../services/jobs/jobsApi";
import { logoutFromNext } from "../services/auth/authApi.js";
import { COMPANY_ROLE_LABELS } from "@/app/lib/company-rules";

import "../styles/admin/dashboardJobs.css";
import "../styles/admin/company.css";

const EMPTY_FORM = { name: "", domain: "", description: "" };

const CONFIRM_DEACTIVATE =
  "Inativar a empresa? As vagas dela saem da busca e dos links compartilhados enquanto ela " +
  "estiver inativa. Você e sua equipe continuam vendo e editando tudo. Dá para reativar quando quiser.";

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleDateString("pt-BR");
}

function CompanyForm({ initial, submitLabel, busy, onSubmit, onCancel, idPrefix }) {
  const [form, setForm] = useState(initial);
  const set = (name) => (event) => setForm((prev) => ({ ...prev, [name]: event.target.value }));

  return (
    <form
      className="vn-company__form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit({
          name: form.name.trim(),
          domain: form.domain.trim() || null,
          description: form.description.trim(),
        });
      }}
    >
      <label htmlFor={`${idPrefix}-name`}>
        Nome da empresa*
        <input
          id={`${idPrefix}-name`}
          value={form.name}
          onChange={set("name")}
          maxLength={150}
          required
          autoComplete="organization"
        />
      </label>
      <label htmlFor={`${idPrefix}-domain`}>
        Domínio (opcional)
        <input
          id={`${idPrefix}-domain`}
          value={form.domain}
          onChange={set("domain")}
          maxLength={253}
          placeholder="exemplo.com.br"
          inputMode="url"
          autoComplete="off"
        />
        <small>Só para identificar a empresa. Não é verificado nesta versão.</small>
      </label>
      <label htmlFor={`${idPrefix}-description`}>
        Descrição (opcional)
        <textarea
          id={`${idPrefix}-description`}
          value={form.description}
          onChange={set("description")}
          maxLength={2000}
          rows={4}
        />
      </label>
      <div className="vn-company__form-actions">
        <button type="submit" className="vn-dashboard-jobs__btn-primary" disabled={busy}>
          {busy ? "Salvando..." : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="vn-applications__action" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        )}
      </div>
    </form>
  );
}

export default function CompanyPage() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [soloJobs, setSoloJobs] = useState([]);
  const [selected, setSelected] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [soloReloadKey, setSoloReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getMyCompanyApi({ signal: controller.signal })
      .then((result) => {
        setData(result);
        setError("");
      })
      .catch((loadError) => {
        if (loadError?.name === "AbortError") return;
        setError(loadError?.message || "Não foi possível carregar a empresa.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  const role = data?.role || null;
  const company = data?.company || null;
  const isOwner = role === "owner";

  // Vagas avulsas do dono, que podem ser passadas para a empresa.
  useEffect(() => {
    if (!isOwner) return undefined;
    let active = true;
    getJobsByUser()
      .then((result) => {
        if (!active) return;
        setSoloJobs(result.data.filter((job) => job.company_id === null || job.company_id === undefined));
        setSelected([]);
      })
      .catch(() => {
        if (active) setSoloJobs([]);
      });
    return () => {
      active = false;
    };
  }, [isOwner, soloReloadKey]);

  async function run(key, work, successMessage) {
    if (busy) return;
    setBusy(key);
    try {
      const result = await work();
      if (result && "company" in result) setData(result);
      if (successMessage) toast.success(successMessage);
      return result;
    } catch (actionError) {
      toast.error(actionError?.message || "Não foi possível concluir a operação.");
      return null;
    } finally {
      setBusy("");
    }
  }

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

  const recruiters = useMemo(() => (data?.members || []).filter((m) => m.role !== "owner"), [data]);

  const confirmAnd = (message, work, successMessage, key) => {
    if (!window.confirm(message)) return;
    return run(key, work, successMessage);
  };

  return (
    <section className="vn-dashboard-jobs vn-company">
      <div className="vn-dashboard-jobs__layout">
        <aside className="vn-dashboard-jobs__sidebar">
          <h2 className="vn-dashboard-jobs__sidebar-title">Dashboard</h2>
          <div className="vn-dashboard-jobs__sidebar-menu">
            <Link to="/dashboard" className="vn-dashboard-jobs__sidebar-item">
              Minhas Vagas
            </Link>
            <button type="button" className="vn-dashboard-jobs__sidebar-item active" aria-current="page">
              Minha Empresa
            </button>
            <Link to="/create-job" className="vn-dashboard-jobs__sidebar-item">
              Criar Vaga
            </Link>
            <button type="button" className="vn-dashboard-jobs__sidebar-item" onClick={handleLogout}>
              Sair
            </button>
          </div>
        </aside>

        <main className="vn-dashboard-jobs__content">
          <div className="vn-dashboard-jobs__content-header">
            <div className="vn-dashboard-jobs__content-text">
              <h1>Minha Empresa</h1>
              <p>Pessoas da mesma empresa gerenciam as vagas dela juntas.</p>
            </div>
          </div>

          {loading ? (
            <p role="status">Carregando empresa...</p>
          ) : error ? (
            <div className="vn-dashboard-jobs__error" role="alert">
              <p>{error}</p>
              <button
                type="button"
                className="vn-applications__action"
                onClick={() => {
                  setLoading(true);
                  setError("");
                  setReloadKey((key) => key + 1);
                }}
              >
                Tentar novamente
              </button>
            </div>
          ) : !company ? (
            <section className="vn-company__card" aria-labelledby="create-company-title">
              <h2 id="create-company-title">Criar minha empresa</h2>
              <p>
                Você ainda não tem uma empresa. Ao criar, você vira o dono e pode adicionar outros recrutadores
                (que já tenham conta) para gerenciar as vagas junto com você. Suas vagas atuais continuam
                como estão, com o nome de empresa que você digitou em cada uma.
              </p>
              <CompanyForm
                idPrefix="create"
                initial={EMPTY_FORM}
                submitLabel="Criar empresa"
                busy={busy === "create"}
                onSubmit={(body) => run("create", () => createCompanyApi(body), "Empresa criada.")}
              />
            </section>
          ) : (
            <>
              <section className="vn-company__card" aria-labelledby="company-title">
                <div className="vn-company__title-row">
                  <h2 id="company-title">{company.name}</h2>
                  <span className={`badge badge--${company.status.toLowerCase()}`}>{company.status}</span>
                  <span className="badge badge--papel">{COMPANY_ROLE_LABELS[role] || role}</span>
                </div>

                {editing ? (
                  <CompanyForm
                    idPrefix="edit"
                    initial={{ name: company.name, domain: company.domain || "", description: company.description || "" }}
                    submitLabel="Salvar"
                    busy={busy === "edit"}
                    onCancel={() => setEditing(false)}
                    onSubmit={async (body) => {
                      const result = await run("edit", () => updateCompanyApi(body), "Dados da empresa salvos.");
                      if (result) setEditing(false);
                    }}
                  />
                ) : (
                  <>
                    <p className="vn-company__meta">
                      {company.domain ? (
                        <>
                          Domínio: <strong>{company.domain}</strong> (não verificado)
                        </>
                      ) : (
                        "Sem domínio informado."
                      )}
                    </p>
                    {company.description && <p className="vn-company__description">{company.description}</p>}
                    {company.status === "Inativa" && (
                      <p className="vn-company__warning" role="status">
                        Empresa inativa: as vagas dela não aparecem na busca nem nos links compartilhados.
                      </p>
                    )}
                    {isOwner && (
                      <div className="vn-company__actions">
                        <button type="button" className="vn-applications__action" onClick={() => setEditing(true)}>
                          Editar dados
                        </button>
                        {company.status === "Ativa" ? (
                          <button
                            type="button"
                            className="vn-applications__action"
                            disabled={Boolean(busy)}
                            onClick={() =>
                              confirmAnd(CONFIRM_DEACTIVATE, () => setCompanyStatusApi("deactivate"), "Empresa inativada.", "status")
                            }
                          >
                            Inativar empresa
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="vn-applications__action vn-applications__action--confirm"
                            disabled={Boolean(busy)}
                            onClick={() => run("status", () => setCompanyStatusApi("reactivate"), "Empresa reativada. As vagas ativas voltaram para a busca.")}
                          >
                            Reativar empresa
                          </button>
                        )}
                      </div>
                    )}
                  </>
                )}
              </section>

              <section className="vn-company__card" aria-labelledby="members-title">
                <h2 id="members-title">Membros ({data.members.length})</h2>
                <div className="vn-dashboard-jobs__table-wrap">
                  <div className="vn-dashboard-jobs__table vn-dashboard-jobs__table--stack">
                    <table>
                      <thead>
                        <tr>
                          <th>Nome</th>
                          <th>Papel</th>
                          {isOwner && <th>E-mail</th>}
                          <th>Entrou em</th>
                          <th>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.members.map((member) => (
                          <tr key={member.user_id}>
                            <td data-label="Nome" className="vn-dashboard-jobs__job-title">
                              {member.name}
                              {member.is_me ? " (você)" : ""}
                            </td>
                            <td data-label="Papel">
                              <span className={`badge badge--${member.role === "owner" ? "dono" : "papel"}`}>
                                {COMPANY_ROLE_LABELS[member.role] || member.role}
                              </span>
                            </td>
                            {isOwner && <td data-label="E-mail">{member.email}</td>}
                            <td data-label="Entrou em">{formatDate(member.joined_at)}</td>
                            <td data-label="Ações" className="vn-dashboard-jobs__actions">
                              <div className="vn-company__member-actions">
                              {isOwner && member.role !== "owner" && (
                                <>
                                  <button
                                    type="button"
                                    className="vn-applications__action"
                                    disabled={Boolean(busy)}
                                    onClick={() =>
                                      confirmAnd(
                                        `Transferir a titularidade para ${member.name}? Você passa a ser recrutador da empresa.`,
                                        () => transferCompanyApi(member.user_id),
                                        "Titularidade transferida.",
                                        "transfer",
                                      )
                                    }
                                  >
                                    Transferir titularidade
                                  </button>
                                  <button
                                    type="button"
                                    className="vn-applications__action"
                                    disabled={Boolean(busy)}
                                    onClick={() =>
                                      confirmAnd(
                                        `Remover ${member.name} da empresa? A pessoa perde o acesso às vagas da empresa na hora; as vagas ficam com você.`,
                                        () => removeCompanyMemberApi(member.user_id),
                                        "Membro removido.",
                                        "remove",
                                      )
                                    }
                                  >
                                    Remover
                                  </button>
                                </>
                              )}
                              {member.is_me && !isOwner && (
                                <button
                                  type="button"
                                  className="vn-applications__action"
                                  disabled={Boolean(busy)}
                                  onClick={async () => {
                                    const result = await confirmAnd(
                                      "Sair da empresa? Você perde o acesso às vagas dela na hora. As vagas que você criou nela continuam com a empresa.",
                                      leaveCompanyApi,
                                      "Você saiu da empresa.",
                                      "leave",
                                    );
                                    if (result) setSoloJobs([]);
                                  }}
                                >
                                  Sair da empresa
                                </button>
                              )}
                              {member.is_me && isOwner && <span className="vn-company__hint">Para sair, transfira a titularidade antes.</span>}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {isOwner && (
                  <form
                    className="vn-company__add"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const result = await run("add", () => addCompanyMemberApi(email.trim()), "Membro adicionado.");
                      if (result) setEmail("");
                    }}
                  >
                    <label htmlFor="member-email">
                      Adicionar recrutador pelo e-mail
                      <input
                        id="member-email"
                        type="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        placeholder="pessoa@empresa.com.br"
                        maxLength={255}
                        required
                        autoComplete="off"
                      />
                      <small>
                        A pessoa precisa já ter conta de recrutador e não estar em outra empresa. Nenhum e-mail é
                        enviado.
                      </small>
                    </label>
                    <button type="submit" className="vn-dashboard-jobs__btn-primary" disabled={Boolean(busy)}>
                      {busy === "add" ? "Adicionando..." : "Adicionar"}
                    </button>
                  </form>
                )}
                {!isOwner && recruiters.length >= 0 && (
                  <p className="vn-company__hint">Só o dono da empresa adiciona ou remove membros.</p>
                )}
              </section>

              {isOwner && soloJobs.length > 0 && (
                <section className="vn-company__card" aria-labelledby="solo-title">
                  <h2 id="solo-title">Suas vagas avulsas ({soloJobs.length})</h2>
                  <p>
                    Estas vagas foram criadas antes de você ter uma empresa e só você as gerencia. Passe para a
                    empresa as que a equipe também deve gerenciar. O nome de empresa digitado em cada vaga não muda.
                  </p>
                  <ul className="vn-company__solo-list">
                    {soloJobs.map((job) => (
                      <li key={job.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={selected.includes(job.id)}
                            onChange={(event) =>
                              setSelected((prev) =>
                                event.target.checked ? [...prev, job.id] : prev.filter((id) => id !== job.id),
                              )
                            }
                          />
                          <span>
                            {job.title} <small>({job.company} · {job.status})</small>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="vn-dashboard-jobs__btn-primary"
                    disabled={selected.length === 0 || Boolean(busy)}
                    onClick={async () => {
                      const result = await run("attach", () => attachJobsToCompanyApi(selected), "");
                      if (result) {
                        toast.success(`${result.attached} vaga(s) passaram para a empresa.`);
                        setSoloReloadKey((key) => key + 1);
                      }
                    }}
                  >
                    {busy === "attach" ? "Passando..." : `Passar ${selected.length || ""} para a empresa`.replace("  ", " ")}
                  </button>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </section>
  );
}
