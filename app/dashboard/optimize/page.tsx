"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import type { Suggestion } from "../../lib/resume-compare";
import { diffWords } from "../../lib/resume-guard";
import type { Gap } from "../../lib/resume-score";
import { resumeRequest, type SavedResume } from "../../store/useCVStore";
import AiMode from "../../components/ai/AiMode";
import AiConsent from "../shared31/AiConsent";
import ConfirmedResume from "../shared31/ConfirmedResume";
import JobPicker, { jobFromUrl } from "../shared31/JobPicker";

// Nome da parte do currículo em português ("experience.0.period" vira "Experiência 1").
const AREAS: Record<string, string> = {
  name: "Nome", email: "E-mail", phone: "Telefone", location: "Cidade/estado",
  summary: "Resumo", skills: "Habilidades", experience: "Experiência", education: "Formação",
};
function areaOf(field: string) {
  const [area, index] = field.split(".");
  const label = AREAS[area] || "Currículo";
  return index === undefined ? label : `${label} ${Number(index) + 1}`;
}

type Result = {
  mode: "ai" | "rules";
  notice: string;
  revision: number;
  suggestions: { id: string; label: string; before: string; after: string }[];
  discarded: { id: string; label: string; reasons: string[] }[];
  gaps: Gap[];
  rules: Suggestion[];
  disclaimer: string;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function Optimizer({ resume }: { resume: SavedResume }) {
  const [job, setJob] = useState<{ id: string; label: string } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const id = jobFromUrl();
    // Só preenche a vaga; a IA só é chamada quando a pessoa pede.
    if (id) queueMicrotask(() => setJob({ id, label: "Vaga escolhida na comparação" }));
  }, []);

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

  const generate = () =>
    run(async () => {
      setSaved(false);
      setAccepted([]);
      setResult(await resumeRequest<Result>(`/${resume.id}/optimize`, { method: "POST", headers: JSON_HEADERS, body: JSON.stringify({ jobId: job?.id }) }));
    });

  const save = () =>
    run(async () => {
      if (!result || !window.confirm("Criar uma nova versão com as mudanças aceitas?")) return;
      await resumeRequest(`/${resume.id}/optimize/save`, {
        method: "POST",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          confirm: true,
          revision: result.revision,
          jobId: job?.id,
          rewrites: result.suggestions.filter((s) => accepted.includes(s.id)).map((s) => ({ id: s.id, text: s.after })),
          rules: result.rules.filter((r) => accepted.includes(r.id)).map((r) => r.id),
        }),
      });
      setSaved(true);
      setResult(null);
    });

  const choose = (id: string, yes: boolean) => setAccepted((list) => (yes ? [...list.filter((x) => x !== id), id] : list.filter((x) => x !== id)));

  return (
    <>
      <p>Usando a versão {resume.version} confirmada. Vaga é opcional.</p>
      <AiConsent />
      <JobPicker selected={job} onSelect={(next) => { setJob(next); setResult(null); }} />
      <p><Button disabled={busy} onClick={() => void generate()}>{busy ? "Aguarde..." : "Gerar sugestões"}</Button></p>
      {message && <p role="alert">{message}</p>}
      {saved && <p role="status">Nova versão salva e já confirmada. <Link className="vn-link" href="/dashboard/versions">Ver versões</Link></p>}

      {result && (
        <>
          <p className="vn-note">{result.disclaimer}</p>
          <p><AiMode mode={result.mode} /></p>
          {result.notice && <p role="status">{result.notice}</p>}

          {result.suggestions.map((s) => {
            const parts = diffWords(s.before, s.after);
            return (
              <article className="f31__card" key={s.id}>
                <h2>{s.label}</h2>
                <h3>Antes</h3>
                <p>{parts.filter((p) => p.type !== "added").map((p, i) => (p.type === "removed" ? <del key={i}>{p.text}</del> : p.text))}</p>
                <h3>Depois</h3>
                <p>{parts.filter((p) => p.type !== "removed").map((p, i) => (p.type === "added" ? <ins key={i}>{p.text}</ins> : p.text))}</p>
                <div className="f31__row">
                  <Button size="sm" aria-pressed={accepted.includes(s.id)} variant={accepted.includes(s.id) ? undefined : "secondary"} onClick={() => choose(s.id, true)}>
                    {accepted.includes(s.id) ? "Aceita" : "Aceitar"}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => choose(s.id, false)}>Recusar</Button>
                </div>
              </article>
            );
          })}
          {result.mode === "ai" && !result.suggestions.length && <p>A IA não trouxe reescritas aproveitáveis.</p>}

          {result.discarded.length > 0 && (
            <section className="f31__card">
              <h2>Descartadas por segurança</h2>
              {result.discarded.map((d) => <p key={d.id}>{d.label}: {d.reasons.join(", ")}.</p>)}
            </section>
          )}

          {result.rules.length > 0 && (
            <section className="f31__card">
              <h2>Ajustes para a vaga</h2>
              {result.rules.map((r) => (
                <p key={r.id}>
                  <input type="checkbox" id={r.id} checked={accepted.includes(r.id)} onChange={(e) => choose(r.id, e.target.checked)} />{" "}
                  <label htmlFor={r.id} style={{ display: "inline" }}><strong>{r.title}</strong>. {r.reason}</label>
                </p>
              ))}
            </section>
          )}

          {result.gaps.length > 0 && (
            <section className="f31__card">
              <h2>Pontos a melhorar</h2>
              {result.gaps.map((g, i) => <p key={i}><strong>{areaOf(g.field)}</strong>: {g.problem} {g.suggestion}</p>)}
              <p><Link className="vn-link" href="/dashboard/review">Editar o perfil</Link></p>
            </section>
          )}

          <p><Button disabled={busy || !accepted.length} onClick={() => void save()}>Salvar como nova versão ({accepted.length})</Button></p>
        </>
      )}
    </>
  );
}

export default function OptimizePage() {
  return <ConfirmedResume title="Otimizar currículo">{(resume) => <Optimizer resume={resume} />}</ConfirmedResume>;
}
