import { useLocation, useNavigate, useParams, useSearchParams } from "../shared/navigation/router";
import { useEffect, useMemo, useState } from "react";

import JobList from "./JobList.jsx";
import SearchBar from "./SearchBar.jsx";
import AdvancedFilters, { SortSelect } from "./AdvancedFilters.jsx";
import {
  EMPTY_JOB_FILTERS,
  filterJobsLocally,
  hasActiveJobFilters,
  hasUnknownGroup,
  jobFiltersToQuery,
  parseJobFilters,
} from "@/app/lib/job-filters";
import JobDetail from "./JobDetail.jsx";
import { getJobById } from "../services/jobs/jobsApi.js";

import "../styles/jobs/Home.css";

export default function Home({ loadJobs }) {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  // A URL guarda a busca (card #76): dá para compartilhar e usar o "voltar".
  const urlQuery = jobFiltersToQuery(parseJobFilters(searchParams)).toString();
  const [filters, setFilters] = useState(() => parseJobFilters(searchParams));
  const [seenQuery, setSeenQuery] = useState(urlQuery);
  const [pushedQuery, setPushedQuery] = useState(urlQuery);
  if (urlQuery !== seenQuery) {
    setSeenQuery(urlQuery);
    // Mudança que não saiu desta tela (botão voltar, link): a URL manda.
    if (urlQuery !== pushedQuery) {
      setPushedQuery(urlQuery);
      setFilters(parseJobFilters(searchParams));
    }
  }
  const filtersQuery = jobFiltersToQuery(filters).toString();
  const [jobListing, setJobListing] = useState(null);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [errorJobs, setErrorJobs] = useState(null);
  const [detailOpen, setDetailOpen] = useState(false);

  useEffect(() => {
    if (filtersQuery === urlQuery) return undefined;
    const timeout = setTimeout(() => {
      setPushedQuery(filtersQuery);
      navigate(filtersQuery ? `${pathname}?${filtersQuery}` : pathname, { scroll: false });
    }, 600);
    return () => clearTimeout(timeout);
    // urlQuery fica fora: quem dispara a gravação é a mudança nos filtros.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersQuery, pathname, navigate]);
  const [jobDetail, setJobDetail] = useState({
    id: null,
    job: null,
    loading: false,
    error: null,
    notFound: false,
  });

  useEffect(() => {
    const controller = new AbortController();
    const timeout = setTimeout(() => {
      setLoadingJobs(true);
      setErrorJobs(null);
      loadJobs({
        signal: controller.signal,
        filters: parseJobFilters(new URLSearchParams(filtersQuery)),
      })
        .then((listing) => {
          if (!controller.signal.aborted) setJobListing(listing);
        })
        .catch((error) => {
          if (controller.signal.aborted) return;
          setJobListing(null);
          setErrorJobs(error instanceof Error ? error.message : "Erro ao carregar vagas");
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingJobs(false);
        });
    }, 250);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [loadJobs, filtersQuery]);

  function setFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value, page: 1 }));
  }

  function clearFilters() {
    setFilters((current) => ({ ...EMPTY_JOB_FILTERS, sort: current.sort }));
  }

  function closeDetail() {
    setDetailOpen(false);
  }

  useEffect(() => {
    if (!detailOpen) return undefined;

    const isMobile = window.matchMedia("(max-width: 768px)").matches;
    if (!isMobile) return undefined;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event) {
      if (event.key === "Escape") setDetailOpen(false);
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [detailOpen]);

  // Sem vaga na URL, esquece o detalhe anterior. "Carregando" é calculado abaixo.
  if (!id && jobDetail.id !== null) {
    setJobDetail({ id: null, job: null, loading: false, error: null, notFound: false });
  }

  useEffect(() => {
    if (!id) return undefined;

    const controller = new AbortController();

    getJobById(id, { signal: controller.signal })
      .then((job) => {
        setJobDetail({ id, job, loading: false, error: null, notFound: false });
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        const notFound = error?.status === 404;
        setJobDetail({
          id,
          job: null,
          loading: false,
          error: notFound ? null : error.message,
          notFound,
        });
      });

    return () => controller.abort();
  }, [id]);

  function handleSelect(job) {
    if (!job?.id) return;
    setDetailOpen(true);
  }

  const hasSearchFilters = hasActiveJobFilters(filters);

  const filteredJobs = useMemo(() => {
    const listed = Array.isArray(jobListing?.jobs) ? jobListing.jobs : [];
    if (jobListing?.databasePaginated) return listed;
    // Fonte alternativa (sem banco): os mesmos filtros, aqui no navegador.
    return filterJobsLocally(listed, parseJobFilters(new URLSearchParams(filtersQuery)));
  }, [jobListing, filtersQuery]);

  const facets = useMemo(() => {
    if (jobListing?.facets) return jobListing.facets;
    const listed = Array.isArray(jobListing?.jobs) ? jobListing.jobs : [];
    return {
      salary: listed.some((job) => Number(job.salary_max ?? job.salary_min) > 0),
      sources: [...new Set(listed.map((job) => job.source).filter(Boolean))],
      areas: [...new Set(listed.map((job) => job.area).filter(Boolean))],
    };
  }, [jobListing]);
  const resultCount = jobListing?.databasePaginated ? jobListing.totalCount : filteredJobs.length;
  const noSearchResults = hasSearchFilters && filteredJobs.length === 0;
  const totalPages = jobListing?.databasePaginated
    ? jobListing.totalPages
    : Math.ceil(filteredJobs.length / 30);
  const loadingJobDetail = Boolean(id) && (jobDetail.id !== id || jobDetail.loading);
  const selectedJob = useMemo(() => {
    if (noSearchResults || !id) return null;
    return jobDetail.id === id ? jobDetail.job : null;
  }, [id, noSearchResults, jobDetail]);
  const selectedJobNotFound =
    Boolean(id) && jobDetail.id === id && jobDetail.notFound;

  if ((errorJobs || loadingJobs) && !jobListing) {
    return (
      <>
        <div className="home-page page-wrapper">
          <div className="container">
            {errorJobs ? (
              <div className="error-container" role="alert">
                <h2>Erro ao carregar vagas</h2>
                <p>{errorJobs}</p>
                <button type="button" onClick={() => window.location.reload()}>
                  Tentar novamente
                </button>
              </div>
            ) : (
              <p className="home-loading" role="status">Carregando vagas...</p>
            )}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="home-page page-wrapper">
        <div className="container">
          {errorJobs && (
            <div className="error-container" role="alert">
              <p>{errorJobs}</p>
            </div>
          )}
          {loadingJobs && (
            <p className="home-loading" role="status">Atualizando vagas...</p>
          )}
          <section className="search-area">
            <SearchBar
              searchText={filters.search}
              setSearchText={(value) => setFilter("search", value)}
              location={filters.location}
              setLocation={(value) => setFilter("location", value)}
              onlyRemote={filters.mode === "remote"}
              setOnlyRemote={(value) => setFilter("mode", value ? "remote" : "")}
              allModes={!filters.mode}
              employmentType={filters.employmentType}
              setEmploymentType={(value) => setFilter("employmentType", value)}
              onClearAll={clearFilters}
              extraFilters={<AdvancedFilters filters={filters} setFilter={setFilter} facets={facets} />}
            />
            <details className="job-filters">
              <summary>Mais filtros</summary>
              <AdvancedFilters filters={filters} setFilter={setFilter} facets={facets} />
              <button type="button" className="job-filters__clear" onClick={clearFilters}>
                Limpar filtros
              </button>
            </details>
            <div className="job-results-bar">
              <p role="status">
                {resultCount === 1 ? "1 vaga encontrada" : `${resultCount ?? 0} vagas encontradas`}
              </p>
              {hasUnknownGroup(filters) && (
                <p className="job-results-note">
                  Primeiro as vagas que confirmam o filtro; depois as que não informam.
                </p>
              )}
              <SortSelect value={filters.sort} onChange={(value) => setFilter("sort", value)} salary={facets.salary} />
            </div>
          </section>
          <main className="layout">
            <aside className="job-list">
              <JobList
                jobs={filteredJobs}
                selectedJobId={selectedJob?.id}
                onSelect={handleSelect}
                noSearchResults={noSearchResults}
                currentPage={filters.page}
                totalPages={totalPages}
                onPageChange={(page) => setFilters((current) => ({ ...current, page }))}
                linkQuery={filtersQuery}
                serverPaginated={Boolean(jobListing?.databasePaginated)}
              />
            </aside>
            <section
              className={`job-detail-panel ${detailOpen ? "is-open" : ""}`}
              onClick={(event) => {
                if (event.target === event.currentTarget) closeDetail();
              }}
            >
              <div className="job-detail-sheet" role="dialog" aria-modal="true" aria-label="Detalhes da vaga">
                <button
                  type="button"
                  className="job-detail-close"
                  onClick={closeDetail}
                  aria-label="Fechar detalhes da vaga"
                >
                  ✕
                </button>
                <JobDetail
                  job={selectedJob}
                  loading={loadingJobDetail}
                  error={jobDetail.id === id ? jobDetail.error : null}
                  notFound={selectedJobNotFound}
                  noSearchResults={noSearchResults}
                />
              </div>
            </section>
          </main>
        </div>
      </div>
    </>
  );
}
