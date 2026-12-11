import {
  fetchGithubJobById,
  fetchGithubJobs,
  fetchScraperJobById,
} from "./githubJobsApi.js";
import { jobFiltersToQuery } from "@/app/lib/job-filters";
import { resolveJobUrl } from "@/app/lib/job-url";

function waitBeforeRetry(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("The request was aborted.", "AbortError"));
      return;
    }

    const timeout = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, 250);
    const abort = () => {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abort);
      reject(new DOMException("The request was aborted.", "AbortError"));
    };
    signal?.addEventListener("abort", abort, { once: true });
  });
}

async function fetchDatabaseJobs(options = {}) {
  const params = jobFiltersToQuery(options.filters ?? {});
  params.set("page", String(options.filters?.page || 1));

  let response;
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      response = await fetch(`/portal/api/database-jobs?${params}`, {
        headers: { Accept: "application/json" },
        signal: options.signal,
        cache: "no-store",
      });
    } catch (error) {
      if (options.signal?.aborted || attempt === 2 || !(error instanceof TypeError)) {
        throw error;
      }
      await waitBeforeRetry(options.signal);
      continue;
    }

    if (
      attempt < 2 &&
      (response.status === 429 || response.status >= 500)
    ) {
      await waitBeforeRetry(options.signal);
      continue;
    }
    break;
  }
  const data = await response.json().catch(() => null);

  if (data?.configured === false) return null;
  if (!response.ok) {
    throw new Error(data?.error || "Não foi possível consultar as vagas no banco.");
  }
  if (!Array.isArray(data?.jobs)) {
    throw new Error("O banco de dados retornou uma lista de vagas inválida.");
  }
  return {
    ...data,
    jobs: data.jobs.map(withResolvedJobUrl),
  };
}

async function fetchDatabaseJobById(id, options = {}) {
  const params = new URLSearchParams({ id });
  const response = await fetch(`/portal/api/database-jobs?${params}`, {
    headers: { Accept: "application/json" },
    signal: options.signal,
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(data?.error || "Não foi possível consultar a vaga no banco.");
  }
  if (!Array.isArray(data?.jobs) || !data.jobs[0]) {
    throw new Error("Vaga não encontrada.");
  }
  return withResolvedJobUrl(data.jobs[0]);
}

async function myJobsRequest(path = "", options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/my-jobs${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Não foi possível carregar suas vagas.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

async function applicationsRequest(path = "", options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/applications${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Não foi possível concluir a operação de candidatura.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

function getApplicationSource(job) {
  const id = String(job?.id ?? "");
  if (id.startsWith("employer-")) return "employer";
  if (id.startsWith("recruiter-")) return "recruiter";
  if (id.startsWith("github-") || job?.source === "GitHub") return "github";
  if (id.startsWith("scraper-") || job?.source === "Job scraper") return "scraper";
  if (id.startsWith("mysql-")) return "mysql";
  return job?.externalSource ? "external" : "other";
}

function getApplicationUrl(job) {
  return resolveJobUrl(job) || null;
}

function withResolvedJobUrl(job) {
  const url = resolveJobUrl(job);
  return { ...job, url, apply_url: url };
}

function getApplicationLocation(job) {
  const city = String(job?.city || "").trim();
  const state = String(job?.state || "").trim();
  return (
    String(job?.location || "").trim() ||
    (city && state ? `${city}, ${state}` : city || state) ||
    String(job?.work_mode || job?.work_model || job?.modality || "").trim() ||
    "Local não informada"
  );
}

export async function getMyJobById(id, options = {}) {
  const data = await myJobsRequest(
    `/${encodeURIComponent(String(id))}`,
    options,
  );
  if (!data?.job) throw new Error("Vaga não encontrada.");
  return withResolvedJobUrl(data.job);
}

function toPortalJob(job, provider) {
  if (!job || typeof job !== "object" || job.id === null || job.id === undefined) {
    throw new Error("A fonte alternativa retornou uma vaga inválida.");
  }

  const isScraper = provider === "job-scraper";
  const workModel = job.work_mode || job.workModel || job.work_model || job.modality || "";
  const normalizedWorkModel = String(workModel).toLowerCase();
  const workMode =
    normalizedWorkModel === "remoto" || normalizedWorkModel === "remote"
      ? "Remoto"
      : normalizedWorkModel === "híbrido" ||
          normalizedWorkModel === "hibrido" ||
          normalizedWorkModel === "hybrid"
        ? "Híbrido"
        : normalizedWorkModel === "presencial" ||
            normalizedWorkModel === "onsite" ||
            normalizedWorkModel === "on-site"
          ? "Presencial"
          : "Não informado";
  const externalUrl = resolveJobUrl(job);
  const city = String(job.city || "").trim();
  const state = String(job.state || "").trim();
  const location =
    job.location ||
    (city && state ? `${city}, ${state}` : city || state) ||
    (workMode === "Não informado" ? "Local não informado" : workMode);

  return {
    ...job,
    id: `${isScraper ? "scraper" : "github"}-${job.id}`,
    company: job.company || job.postedBy || job.posted_by || "Empresa não informada",
    source: isScraper ? job.source || "Job scraper" : "GitHub",
    externalSource: true,
    work_mode: workMode,
    employment_type:
      job.employment_type || job.contractType || job.type || "Não informado",
    location,
    url: externalUrl,
    apply_url: externalUrl,
    posted_at: job.published_at || job.posted_at || job.postedAt || job.created_at,
  };
}

export async function fetchJobs(options = {}) {
  let databaseState = "indisponível";
  try {
    const databaseJobs = await fetchDatabaseJobs(options);
    if (databaseJobs) return databaseJobs;
    databaseState = "não configurado";
  } catch (databaseError) {
    if (options.signal?.aborted) throw databaseError;
  }

  try {
    const { jobs, provider } = await fetchGithubJobs({
      page: 1,
      limit: 100,
      signal: options.signal,
    });
    const fallbackJobs = jobs.map((job) => toPortalJob(job, provider));
    return {
      jobs: fallbackJobs,
      page: 1,
      pageSize: 30,
      totalCount: fallbackJobs.length,
      totalPages: Math.ceil(fallbackJobs.length / 30),
      databasePaginated: false,
    };
  } catch (fallbackError) {
    const detail =
      fallbackError instanceof Error
        ? fallbackError.message
        : "fonte alternativa indisponível";
    throw new Error(
      `Não foi possível carregar vagas. Banco ${databaseState}; fonte pública: ${detail}`,
    );
  }
}

export async function getJobById(id, options = {}) {
  const jobId = String(id);
  if (jobId.startsWith("employer-")) {
    return getMyJobById(jobId, options);
  }
  if (jobId.startsWith("mysql-")) {
    return fetchDatabaseJobById(jobId.slice("mysql-".length), options);
  }
  if (jobId.startsWith("recruiter-")) {
    return fetchDatabaseJobById(jobId, options);
  }
  if (jobId.startsWith("scraper-")) {
    const job = await fetchScraperJobById(
      jobId.slice("scraper-".length),
      options,
    );
    return toPortalJob(job, "job-scraper");
  }
  if (jobId.startsWith("github-")) {
    const job = await fetchGithubJobById(jobId.slice("github-".length), options);
    return toPortalJob(job, "github");
  }

  return toPortalJob(await fetchGithubJobById(jobId, options), "github");
}

export async function createJobApi(jobData) {
  const result = await myJobsRequest("", {
    method: "POST",
    body: jobData,
  });
  if (!result?.job) throw new Error("A API não retornou a vaga criada.");
  return result.job;
}

export async function updateJobApi(id, jobData) {
  const result = await myJobsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "PUT",
    body: jobData,
  });
  if (!result?.job) throw new Error("A API não retornou a vaga atualizada.");
  return result.job;
}

/** "Excluir" arquiva a vaga (ela some da busca; salvos e candidaturas ficam no histórico). */
export async function deleteJobApi(id) {
  return myJobsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "DELETE",
  });
}

/** Pausa, reativa, arquiva ou restaura. action: pause | reactivate | archive | restore. */
export async function changeJobStatusApi(id, action) {
  const result = await myJobsRequest(
    `/${encodeURIComponent(String(id))}/status`,
    { method: "POST", body: { action } },
  );
  if (!result?.job) throw new Error("A API não retornou a vaga atualizada.");
  return result.job;
}

async function companyRequest(path = "", options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/company${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Não foi possível concluir a operação da empresa.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Empresa da pessoa: { company, role, members } (company nula se não tiver). */
export const getMyCompanyApi = (options) => companyRequest("", options);
export const createCompanyApi = (body) => companyRequest("", { method: "POST", body });
export const updateCompanyApi = (body) => companyRequest("", { method: "PUT", body });
/** action: deactivate | reactivate. Empresa inativa some da busca com as vagas dela. */
export const setCompanyStatusApi = (action) =>
  companyRequest("/status", { method: "POST", body: { action } });
export const addCompanyMemberApi = (email) =>
  companyRequest("/members", { method: "POST", body: { email } });
export const removeCompanyMemberApi = (userId) =>
  companyRequest(`/members/${encodeURIComponent(String(userId))}`, { method: "DELETE" });
export const leaveCompanyApi = () => companyRequest("/leave", { method: "POST", body: {} });
export const transferCompanyApi = (userId) =>
  companyRequest("/transfer", { method: "POST", body: { user_id: userId } });
export const attachJobsToCompanyApi = (ids) =>
  companyRequest("/jobs/attach", { method: "POST", body: { ids } });

export async function getJobs() { return fetchJobs(); }
export async function deleteJob(id) { return deleteJobApi(id); }
export async function getJobsByUser(options = {}) {
  const result = await myJobsRequest("", options);
  if (!Array.isArray(result?.jobs)) {
    throw new Error("A API retornou uma lista de vagas inválida.");
  }
  const jobs = result.jobs;
  return { ok: true, data: jobs };
}

export async function fetchMyApplicationsApi() {
  const data = await applicationsRequest();
  if (!Array.isArray(data?.applications)) {
    throw new Error("A API retornou uma lista de candidaturas inválida.");
  }
  return data.applications;
}

export async function applyToJobApi(job) {
  if (!job || job.id === undefined || job.id === null) {
    throw new Error("Vaga inválida para registrar a candidatura.");
  }
  const data = await applicationsRequest("", {
    method: "POST",
    body: {
      job_id: String(job.id),
      job_source: getApplicationSource(job),
      job_title: String(job.title || "Vaga sem título"),
      company: String(job.company || job.posted_by || job.postedBy || "Empresa não informada"),
      location: getApplicationLocation(job),
      apply_url: getApplicationUrl(job),
    },
  });
  if (!data?.application) {
    throw new Error("A API não retornou os dados da candidatura.");
  }
  return data.application;
}

export async function updateApplicationStatusApi(id, status) {
  const data = await applicationsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "PATCH",
    body: { status },
  });
  if (!data?.application) {
    throw new Error("A API não retornou os dados da candidatura atualizada.");
  }
  return data.application;
}

/** Detalhe com linha do tempo (card #56). */
export async function fetchApplicationDetailApi(id, options = {}) {
  const data = await applicationsRequest(`/${encodeURIComponent(String(id))}`, options);
  if (!data?.application || !Array.isArray(data.events)) {
    throw new Error("A API não retornou o histórico da candidatura.");
  }
  return data;
}

/** Muda estado e/ou nota: { status?, note? }. Devolve candidatura e eventos. */
export async function patchApplicationApi(id, changes) {
  const data = await applicationsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "PATCH",
    body: changes,
  });
  if (!data?.application) {
    throw new Error("A API não retornou a candidatura atualizada.");
  }
  return data;
}

export async function deleteApplicationApi(id) {
  return applicationsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "DELETE",
  });
}
// ---- Vagas salvas (card #52) ----

async function savedJobsRequest(path = "", options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/saved-jobs${path}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(
      data?.message || "Não foi possível concluir a operação com vagas salvas.",
    );
    error.status = response.status;
    throw error;
  }
  return data;
}

/** Chave que identifica a vaga no servidor: mesma origem + mesmo id. */
export function getSavedJobKey(job) {
  return `${getApplicationSource(job)}:${String(job?.id ?? "")}`;
}

export function savedJobKeyOf(savedJob) {
  return `${savedJob.job_source}:${savedJob.job_id}`;
}

export async function fetchSavedJobsApi(options = {}) {
  const data = await savedJobsRequest("", options);
  if (!Array.isArray(data?.saved_jobs)) {
    throw new Error("A API retornou uma lista de vagas salvas inválida.");
  }
  return data.saved_jobs;
}

export async function saveJobApi(job) {
  if (!job || job.id === undefined || job.id === null) {
    throw new Error("Vaga inválida para salvar.");
  }
  const data = await savedJobsRequest("", {
    method: "POST",
    body: {
      job_id: String(job.id),
      job_source: getApplicationSource(job),
      job_title: String(job.title || "Vaga sem título"),
      company: String(job.company || job.posted_by || job.postedBy || "Empresa não informada"),
      location: getApplicationLocation(job),
      apply_url: getApplicationUrl(job),
    },
  });
  if (!data?.saved_job) {
    throw new Error("A API não retornou a vaga salva.");
  }
  return data.saved_job;
}

export async function removeSavedJobApi(id) {
  return savedJobsRequest(`/${encodeURIComponent(String(id))}`, {
    method: "DELETE",
  });
}
// ---- Reportar vaga (card #54) ----

async function jobReportsRequest(query = "", options = {}) {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api/job-reports${query}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message || "Não foi possível concluir o report.");
    error.status = response.status;
    error.report = data?.report || null;
    throw error;
  }
  return data;
}

/** Report que o usuário já fez para esta vaga (ou null). */
export async function fetchMyJobReportApi(job, options = {}) {
  const params = new URLSearchParams({
    job_source: getApplicationSource(job),
    job_id: String(job.id),
  });
  const data = await jobReportsRequest(`?${params}`, options);
  return data?.report || null;
}

export async function reportJobApi(job, reason, details) {
  const data = await jobReportsRequest("", {
    method: "POST",
    body: {
      job_id: String(job.id),
      job_source: getApplicationSource(job),
      job_title: String(job.title || "Vaga sem título"),
      company: String(job.company || job.posted_by || job.postedBy || "Empresa não informada"),
      location: getApplicationLocation(job),
      apply_url: getApplicationUrl(job),
      reason,
      details,
    },
  });
  if (!data?.report) throw new Error("A API não retornou o report.");
  return data.report;
}
// ---- Histórico de vagas vistas e consentimentos (card #55) ----

async function portalJsonRequest(url, options = {}, fallbackMessage) {
  const { method = "GET", body, signal, keepalive } = options;
  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    keepalive,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message || fallbackMessage);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchJobHistoryApi(options = {}) {
  const data = await portalJsonRequest("/api/job-views", options, "Não foi possível carregar o histórico.");
  if (!Array.isArray(data?.views)) {
    throw new Error("A API retornou um histórico inválido.");
  }
  return { enabled: data.history_enabled === true, views: data.views };
}

/** Registra a visita. O servidor ignora se o usuário não consentiu. */
export async function recordJobViewApi(job) {
  if (!job || job.id === undefined || job.id === null) return null;
  return portalJsonRequest(
    "/api/job-views",
    {
      method: "POST",
      keepalive: true,
      body: {
        job_id: String(job.id),
        job_source: getApplicationSource(job),
        job_title: String(job.title || "Vaga sem título"),
        company: String(job.company || job.posted_by || job.postedBy || "Empresa não informada"),
        location: getApplicationLocation(job),
        apply_url: getApplicationUrl(job),
      },
    },
    "Não foi possível registrar a visita.",
  );
}

export async function clearJobHistoryApi() {
  return portalJsonRequest("/api/job-views", { method: "DELETE" }, "Não foi possível limpar o histórico.");
}

export async function fetchConsentsApi(options = {}) {
  const data = await portalJsonRequest("/api/consents", options, "Não foi possível carregar suas preferências de privacidade.");
  return data.consents;
}

export async function setConsentApi(type, granted) {
  const data = await portalJsonRequest(
    "/api/consents",
    { method: "PUT", body: { type, granted } },
    "Não foi possível salvar sua preferência.",
  );
  return data.consents;
}

// ---- Alertas de vagas (card #57) ----

export async function fetchJobAlertsApi(options = {}) {
  const data = await portalJsonRequest("/api/job-alerts", options, "Não foi possível carregar os alertas.");
  if (!Array.isArray(data?.alerts)) throw new Error("A API retornou uma lista de alertas inválida.");
  return data.alerts;
}

export async function createJobAlertApi(alert) {
  const data = await portalJsonRequest("/api/job-alerts", { method: "POST", body: alert }, "Não foi possível criar o alerta.");
  return data.alert;
}

export async function updateJobAlertApi(id, changes) {
  const data = await portalJsonRequest(`/api/job-alerts/${encodeURIComponent(String(id))}`, { method: "PATCH", body: changes }, "Não foi possível atualizar o alerta.");
  return data.alert;
}

export async function deleteJobAlertApi(id) {
  return portalJsonRequest(`/api/job-alerts/${encodeURIComponent(String(id))}`, { method: "DELETE" }, "Não foi possível excluir o alerta.");
}

// ---- Candidatura pelo portal (consentimento + cópia enviada à empresa) ----

async function portalApplyRequest(jobId, options = {}) {
  const { method = "GET", body, query = "", signal } = options;
  const response = await fetch(`/api/portal-apply/${encodeURIComponent(String(jobId))}${query}`, {
    method,
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal,
    credentials: "same-origin",
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.message || "Não foi possível concluir a candidatura pelo portal.");
    error.status = response.status;
    error.code = data?.code;
    error.preview = data?.preview;
    throw error;
  }
  return data;
}

/** Prévia: texto do consentimento, cópia exata do que será enviado e a impressão digital dela. */
export const getPortalApplyPreviewApi = (jobId, { phone = false, signal } = {}) =>
  portalApplyRequest(jobId, { query: phone ? "?phone=1" : "", signal });

/** Envia a candidatura. Se o currículo mudou desde a prévia, falha com status 409 e error.preview. */
export const submitPortalApplicationApi = (jobId, body) =>
  portalApplyRequest(jobId, { method: "POST", body });
