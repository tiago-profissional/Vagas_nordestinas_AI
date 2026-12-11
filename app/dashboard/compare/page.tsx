"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import AiMode from "../../components/ai/AiMode";
import { ResumeSummaryCard } from "./components/ResumeSummaryCard";
import { FiltersCard } from "./components/FiltersCard";
import { RecommendedJobs } from "./components/RecommendedJobs";
import { NextStepCard } from "./components/NextStepCard";
import type { JobFilters, RankedJob, Resume } from "./data/types";
import { sectionTitleClass } from "./data/styles";
import { CompareError, EMPTY_FILTERS, fetchJobExplanation, fetchMatches, type JobExplanation } from "./lib/api";

export default function ComparePage() {
  const [filters, setFilters] = useState<JobFilters>(EMPTY_FILTERS);
  const [ranked, setRanked] = useState<RankedJob[]>([]);
  const [resume, setResume] = useState<Resume | null>(null);
  const [areas, setAreas] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<CompareError | null>(null);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [explanation, setExplanation] = useState<JobExplanation | null>(null);
  const [explanationError, setExplanationError] = useState<string | null>(null);
  const [engine, setEngine] = useState<"python" | "rules" | null>(null);

  // Busca a cada mudança de filtro (com 300 ms de espera ao digitar)
  useEffect(() => {
    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        setLoading(true);
        const data = await fetchMatches(filters, controller.signal);
        setError(null);
        setResume(data.resume);
        setRanked(data.jobs);
        setAreas(data.areas);
        setEngine(data.engine ?? null);
      } catch (failure) {
        if (controller.signal.aborted) return;
        setError(failure instanceof CompareError ? failure : new CompareError("Não foi possível carregar as vagas.", 0));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [filters]);

  const updateFilters = (patch: Partial<JobFilters>) => {
    setSelectedJobId(null);
    setFilters((current) => ({ ...current, ...patch }));
  };

  async function selectJob(jobId: string) {
    setSelectedJobId(jobId);
    setExplanation(null);
    setExplanationError(null);
    try {
      setExplanation(await fetchJobExplanation(jobId));
    } catch (failure) {
      setExplanationError(failure instanceof Error ? failure.message : "Não foi possível carregar as evidências.");
    }
  }

  const selected = ranked.find(({ job }) => job.id === selectedJobId);
  const header = (
    <header>
      <h1 className="vn-title">Comparar currículo com vaga</h1>
      <p className="vn-description">Veja as vagas mais próximas do seu currículo e o motivo de cada uma.</p>
    </header>
  );

  // Sem sessão ou sem currículo confirmado não há o que comparar
  if (error?.status === 401 || (!loading && !error && !resume)) {
    return (
      <>
        {header}
        <section className="vn-card cmp-card">
          {error?.status === 401 ? (
            <>
              <p className="cmp-next__text">Entre na sua conta para comparar seu currículo com as vagas.</p>
              <Link className="vn-button vn-button--outline" href="/portal/login">Entrar</Link>
            </>
          ) : (
            <>
              <p className="cmp-next__text">
                Envie seu currículo e confirme as informações lidas. Só o perfil confirmado é usado na comparação.
              </p>
              <Link className="vn-button vn-button--outline" href="/dashboard">Ir para o currículo</Link>
            </>
          )}
        </section>
      </>
    );
  }

  return (
    <>
      {header}

      {resume && (
        <ResumeSummaryCard
          skillsCount={resume.skills.length}
          experience={resume.experience || "Não informado"}
          location={resume.location || "Não informado"}
        />
      )}

      <FiltersCard filters={filters} areas={areas} onChange={updateFilters} onClear={() => updateFilters(EMPTY_FILTERS)} />

      {error && <p role="alert" className="cmp-next__text">{error.message}</p>}
      {((filters.mode && filters.modeUnknown) || (filters.seniority && filters.seniorityUnknown) || (filters.contract && filters.contractUnknown)) && (
        <p className="cmp-next__text">Primeiro as vagas que confirmam o filtro; depois as que não informam.</p>
      )}
      {loading && !error && <p className="cmp-next__text">Carregando vagas...</p>}

      {!error && ranked.length > 0 && <p className="cmp-next__text"><AiMode mode={engine} /></p>}
      {!error && !(loading && ranked.length === 0) && <RecommendedJobs ranked={ranked} onSelect={selectJob} />}

      {selectedJobId && (
        <section className="vn-card cmp-card" aria-live="polite">
          <h2 className={`${sectionTitleClass} vn-card-heading`}>
            Evidências da compatibilidade{selected ? `: ${selected.job.title}` : ""}
          </h2>
          {!explanation && !explanationError && <p>Carregando explicação...</p>}
          {explanationError && <p role="alert">{explanationError}</p>}
          {explanation && (
            <>
              <p><strong>Compatibilidade: {explanation.score}%</strong> <AiMode mode={explanation.engine} /></p>
              <p className="cmp-next__text">{explanation.disclaimer}</p>
              {explanation.matched_skills.map((evidence) => (
                <article key={evidence.skill} className="cmp-evidence">
                  <h3>{evidence.skill}</h3>
                  <p>Currículo ({evidence.resume_source}): “{evidence.resume_excerpt}”</p>
                  <p>Vaga ({evidence.job_source}): “{evidence.job_excerpt}”</p>
                </article>
              ))}
              {explanation.matched_skills.length === 0 && <p>Nenhum termo da vaga foi encontrado no currículo.</p>}
              {explanation.missing_gaps.length > 0 && (
                <div className="cmp-evidence">
                  <h3>Não encontrado no texto informado</h3>
                  <p>{explanation.missing_gaps.join(", ")}</p>
                  <p className="cmp-next__text">Isso não significa que você não saiba essas habilidades.</p>
                </div>
              )}
              <div className="cmp-evidence__actions">
                <Link className="vn-button vn-button--outline" href={`/portal/jobs/${selectedJobId}`}>Ver a vaga</Link>
                <Link className="vn-button vn-button--outline" href={`/dashboard/compare-resume?job=${selectedJobId}`}>
                  Ajustar o currículo para esta vaga
                </Link>
                <Link className="vn-button vn-button--outline" href={`/dashboard/optimize?job=${selectedJobId}`}>
                  Otimizar o texto para esta vaga
                </Link>
                <Link className="vn-button vn-button--outline" href={`/dashboard/cover-letter?job=${selectedJobId}`}>
                  Gerar carta para esta vaga
                </Link>
              </div>
            </>
          )}
        </section>
      )}

      <NextStepCard />
    </>
  );
}
