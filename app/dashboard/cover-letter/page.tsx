"use client";

import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import { resumeRequest, type SavedResume } from "../../store/useCVStore";
import AiMode from "../../components/ai/AiMode";
import AiConsent from "../shared31/AiConsent";
import ConfirmedResume from "../shared31/ConfirmedResume";
import JobPicker, { jobFromUrl } from "../shared31/JobPicker";

type Result = {
  mode: "ai" | "template";
  notice: string;
  letter: string;
  removed: { sentence: string; reasons: string[] }[];
  job: { title: string; company: string };
  disclaimer: string;
};

function Letter({ resume }: { resume: SavedResume }) {
  const [job, setJob] = useState<{ id: string; label: string } | null>(null);
  const [language, setLanguage] = useState<"pt" | "en">("pt");
  const [result, setResult] = useState<Result | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    const id = jobFromUrl();
    if (id) queueMicrotask(() => setJob({ id, label: "Vaga escolhida na comparação" }));
  }, []);

  async function generate() {
    setBusy(true);
    setMessage("");
    try {
      const data = await resumeRequest<Result>(`/${resume.id}/cover-letter/${job!.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language }),
      });
      setResult(data);
      setText(data.letter);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível gerar a carta.");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage("Carta copiada.");
    } catch {
      setMessage("Não foi possível copiar. Selecione o texto e copie.");
    }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = language === "pt" ? "carta-de-apresentacao.txt" : "cover-letter.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <p>Usando a versão {resume.version} confirmada.</p>
      <AiConsent />
      <JobPicker selected={job} onSelect={(next) => { setJob(next); setResult(null); }} />
      <div className="f31__row">
        <label>
          Idioma
          <select value={language} onChange={(e) => setLanguage(e.target.value as "pt" | "en")}>
            <option value="pt">Português</option>
            <option value="en">Inglês</option>
          </select>
        </label>
        <Button disabled={busy || !job} onClick={() => void generate()}>{busy ? "Aguarde..." : "Gerar rascunho"}</Button>
      </div>
      {message && <p role="status">{message}</p>}

      {result && (
        <>
          <p className="vn-note">{result.disclaimer}</p>
          <p><AiMode mode={result.mode} /></p>
          {result.notice && <p role="status">{result.notice}</p>}
          <label>
            Carta para {result.job.title}{result.job.company ? ` · ${result.job.company}` : ""} (pode editar)
            <textarea value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="f31__row">
            <Button onClick={() => void copy()}>Copiar</Button>
            <Button variant="secondary" onClick={download}>Baixar .txt</Button>
          </div>
          {result.removed.length > 0 && (
            <section className="f31__card">
              <h2>Frases retiradas por segurança</h2>
              {result.removed.map((r, i) => <p key={i}>“{r.sentence}” ({r.reasons.join(", ")})</p>)}
            </section>
          )}
        </>
      )}
    </>
  );
}

export default function CoverLetterPage() {
  return <ConfirmedResume title="Carta de apresentação">{(resume) => <Letter resume={resume} />}</ConfirmedResume>;
}
