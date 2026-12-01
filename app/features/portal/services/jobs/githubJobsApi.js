const FALLBACK_TIMEOUT_MS = 12000;
const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);
const MAX_REQUEST_ATTEMPTS = 2;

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

function createRequestSignal(signal) {
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    FALLBACK_TIMEOUT_MS,
  );
  const abortFromCaller = () => controller.abort();

  if (signal?.aborted) {
    controller.abort();
  } else {
    signal?.addEventListener("abort", abortFromCaller, { once: true });
  }

  return {
    signal: controller.signal,
    cleanup() {
      clearTimeout(timeout);
      signal?.removeEventListener("abort", abortFromCaller);
    },
    timedOut() {
      return controller.signal.aborted && !signal?.aborted;
    },
  };
}

function createQuery(query) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== "" && value !== null && value !== undefined) {
      params.set(key, String(value));
    }
  });
  return params;
}

async function requestJson(url, signal, sourceName) {
  for (let attempt = 1; attempt <= MAX_REQUEST_ATTEMPTS; attempt += 1) {
    const request = createRequestSignal(signal);

    try {
      const response = await fetch(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: request.signal,
        cache: "no-store",
      });
      const data = await response.json().catch(() => null);

      if (data?.configured === false) {
        return null;
      }

      if (!response.ok) {
        const detail = data?.details;
        const safeDetail =
          typeof detail === "string" &&
          (/^GitHub respondeu \d{3}$/.test(detail) ||
            /^fetch failed$/i.test(detail))
            ? detail
            : null;
        const error = new Error(
          safeDetail ||
            data?.error ||
            data?.message ||
            `Erro na fonte ${sourceName}: HTTP ${response.status}`,
        );

        if (
          attempt < MAX_REQUEST_ATTEMPTS &&
          RETRYABLE_STATUS_CODES.has(response.status)
        ) {
          await waitBeforeRetry(signal);
          continue;
        }
        throw error;
      }

      return data;
    } catch (error) {
      if (signal?.aborted) throw error;

      const timedOut = request.timedOut();
      const retryable = timedOut || error instanceof TypeError;
      if (attempt < MAX_REQUEST_ATTEMPTS && retryable) {
        await waitBeforeRetry(signal);
        continue;
      }
      if (timedOut) {
        throw new Error(`Tempo esgotado ao consultar ${sourceName}.`);
      }
      throw error;
    } finally {
      request.cleanup();
    }
  }

  throw new Error(`Falha ao consultar ${sourceName}.`);
}

async function jobScraperApi(query = {}, signal) {
  const params = createQuery(query);
  const suffix = params.toString();
  return requestJson(
    `/portal/api/job-scraper${suffix ? `?${suffix}` : ""}`,
    signal,
    "job-scraper",
  );
}

async function githubApi(query = {}, signal) {
  const params = createQuery(query);
  return requestJson(`/api/collect-jobs?${params.toString()}`, signal, "GitHub");
}

export async function fetchGithubJobs({
  page = 1,
  limit = 100,
  workModel = "",
  seniority = "",
  skill = "",
  search = "",
  signal,
} = {}) {
  let scraperData = null;
  try {
    scraperData = await jobScraperApi({}, signal);
  } catch (error) {
    if (signal?.aborted) throw error;
  }
  const scraperJobs = Array.isArray(scraperData?.jobs)
    ? scraperData.jobs
    : [];
  const provider = scraperJobs.length > 0 ? "job-scraper" : "github";
  const data = scraperJobs.length > 0
    ? scraperData
    : await githubApi({
      page,
      limit,
    }, signal);

  if (Array.isArray(data?.jobs)) {
    const normalize = (value) => String(value || "").toLowerCase();
    const includes = (value, filter) =>
      !filter || normalize(value).includes(normalize(filter));

    const filteredJobs = data.jobs.filter((job) => {
      const jobWorkModel = job.work_mode || job.workModel || "";
      const jobSkills = Array.isArray(job.skills)
        ? job.skills
        : typeof job.skills === "string"
          ? job.skills.split(",").map((item) => item.trim())
          : [];
      const searchable = [
        job.title,
        job.description,
        jobWorkModel,
        job.seniority,
        ...jobSkills,
      ].join(" ");

      return (
        includes(jobWorkModel, workModel) &&
        includes(job.seniority, seniority) &&
        includes(jobSkills.join(" "), skill) &&
        includes(searchable, search)
      );
    });

    return {
      provider,
      jobs:
        provider === "job-scraper"
          ? filteredJobs.slice((page - 1) * limit, page * limit)
          : filteredJobs,
    };
  }

  throw new Error(`A API ${provider} retornou uma lista de vagas inválida.`);
}

export async function fetchGithubJobById(id, { signal } = {}) {
  if (!id) {
    throw new Error("ID da vaga do GitHub não informado.");
  }

  const response = await fetch(`/portal/api/github-jobs/${encodeURIComponent(id)}`, {
    headers: { Accept: "application/json" },
    signal,
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(
      data?.error || `Erro na API do GitHub: HTTP ${response.status}`,
    );
  }
  if (!data?.job || typeof data.job !== "object") {
    throw new Error("A API do GitHub retornou uma vaga inválida.");
  }
  return data.job;
}

export async function fetchScraperJobById(id, { signal } = {}) {
  if (!id) {
    throw new Error("ID da vaga do job-scraper não informado.");
  }

  const params = createQuery({ id });
  const data = await jobScraperApi({ id: params.get("id") }, signal);

  if (!data) {
    throw new Error("A API job-scraper não está configurada.");
  }
  if (!data?.job || typeof data.job !== "object") {
    throw new Error(data?.error || "Vaga não encontrada na API job-scraper.");
  }
  return data.job;
}