"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import type { Comparison } from "../../lib/resume-compare";
import type { ProfileChange, ResumeProfile } from "../../lib/resume-profile";
import { resumeRequest, useCVStore } from "../../store/useCVStore";
import Changes from "./Changes";
import Versions from "./Versions";
import "../review/review.css";

type Job = { id: string; title: string; company: string };
type Result = Comparison & { job: Job; revision: number; preview: { profile: ResumeProfile; changes: ProfileChange[] } };

export default function CompareResumePage() {
  const resume = useCVStore((state) => state.resume);
  const resumes = useCVStore((state) => state.resumes);
  const hasCV = useCVStore((state) => state.hasCV);
  const loadCurrent = useCVStore((state) => state.loadCurrent);
  const [search, setSearch] = useState("");
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!useCVStore.getState().resume) void loadCurrent();
  }, [loadCurrent]);

  // Vindo de /dashboard/compare, a vaga escolhida já abre comparada
  const resumeId = resume?.id;
  useEffect(() => {
    const jobId = new URLSearchParams(window.location.search).get("job");
    if (!resumeId || !jobId || !/^(mysql|recruiter)-[1-9]\d{0,9}$/.test(jobId)) return;
    resumeRequest<Result>(`/${resumeId}/compare/${jobId}`, { method: "POST" })
      .then(setResult)
      .catch((error: Error) => setMessage(error.message));
  }, [resumeId]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir.");
    } finally {
      setBusy(false);
    }
  }

  const findJobs = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const response = await fetch(`/portal/api/database-jobs?${new URLSearchParams({ search, page: "1" })}`);
      const data = await response.json().catch(() => null);
      if (!response.ok || !Array.isArray(data?.jobs)) throw new Error("Não foi possível buscar vagas agora.");
      setResult(null);
      setJobs(data.jobs.slice(0, 10));
    });
  };

  const compare = (jobId: string, accept: string[]) =>
    run(async () => {
      const data = await resumeRequest<Result>(`/${resume!.id}/compare/${jobId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accept }),
      });
      setAccepted(accept);
      setResult(data);
    });

  const save = () =>
    run(async () => {
      await resumeRequest(`/${resume!.id}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: result!.preview.profile, confirm: true, revision: result!.revision }),
      });
      setResult(null);
      setMessage("Mudanças aceitas salvas no perfil confirmado.");
      await loadCurrent();
    });

  if (!hasCV || !resume) {
    return (
      <div className="vn-page vn-stack">
        <h1>Comparar currículo com uma vaga</h1>
        <p>Envie um currículo e espere o processamento. <Link className="vn-link" href="/dashboard">Ir ao painel</Link></p>
      </div>
    );
  }

  return (
    <div className="vn-page vn-stack">
      <h1>Comparar currículo com uma vaga</h1>
      <form className="review" onSubmit={findJobs}>
        <label>Buscar vaga por cargo ou empresa<input value={search} onChange={(e) => setSearch(e.target.value)} maxLength={100} /></label>
        <Button type="submit" size="sm" disabled={busy}>Buscar</Button>
      </form>
      {message && <p role="status">{message}</p>}
      {jobs?.length === 0 && <p>Nenhuma vaga encontrada.</p>}
      {!result && jobs?.map((job) => (
        <Button key={job.id} size="sm" variant="secondary" disabled={busy} onClick={() => void compare(job.id, [])}>
          {job.title} · {job.company}
        </Button>
      ))}

      {result && (
        <section className="review">
          <h2>{result.job.title} · {result.job.company}</h2>
          <p className="vn-note">{result.disclaimer}</p>
          <h3>Requisitos encontrados no currículo</h3>
          <ul>{result.present.map((r) => <li key={r.term}>✓ {r.term} ({r.where})</li>)}</ul>
          {!result.present.length && <p>Nenhum.</p>}
          <h3>Não encontrados</h3>
          <ul>{result.absent.map((r) => <li key={r.term}>✗ {r.term}</li>)}</ul>
          {!result.absent.length && <p>Nenhum.</p>}
          {result.absent.length > 0 && <p>Só acrescente algo se for verdade, editando o perfil.</p>}

          <h3>Sugestões</h3>
          {!result.suggestions.length && <p>Nenhuma sugestão para esta vaga.</p>}
          {result.suggestions.map((s) => (
            <label className="review__check" key={s.id}>
              <input
                type="checkbox"
                disabled={busy}
                checked={accepted.includes(s.id)}
                onChange={(e) => void compare(result.job.id, e.target.checked ? [...accepted, s.id] : accepted.filter((id) => id !== s.id))}
              />
              <span><strong>{s.title}</strong>. {s.reason}</span>
            </label>
          ))}

          <h3>Antes e depois</h3>
          <Changes changes={result.preview.changes} />
          <Button disabled={busy || !result.preview.changes.length} onClick={() => void save()}>Confirmar e salvar mudanças</Button>
          <Button size="sm" variant="secondary" onClick={() => setResult(null)}>Escolher outra vaga</Button>
        </section>
      )}

      <Versions key={resume.id} currentId={resume.id} resumes={resumes} />
    </div>
  );
}
