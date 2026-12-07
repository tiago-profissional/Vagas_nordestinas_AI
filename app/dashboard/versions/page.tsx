"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import { describeField, PROFILE_LABELS, type ResumeProfile } from "../../lib/resume-profile";
import { resumeRequest, useCVStore, type SavedResume } from "../../store/useCVStore";
import "../review/review.css";

const STATUS = { queued: "Na fila", processing: "Processando", completed: "Pronto", failed: "Falhou" };
const WORD = "EXCLUIR";
const JSON_HEADERS = { "Content-Type": "application/json" };

export default function ResumeVersionsPage() {
  const resumes = useCVStore((state) => state.resumes);
  const loadError = useCVStore((state) => state.error);
  const loadCurrent = useCVStore((state) => state.loadCurrent);
  const [view, setView] = useState<{ version: number; profile: ResumeProfile } | null>(null);
  const [confirming, setConfirming] = useState<number | null>(null);
  const [word, setWord] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void loadCurrent();
  }, [loadCurrent]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      const done = await action();
      await loadCurrent();
      setMessage(done);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível concluir.");
    } finally {
      setConfirming(null);
      setBusy(false);
    }
  }

  async function open(resume: SavedResume) {
    setMessage("");
    try {
      const data = await resumeRequest<{ profile: ResumeProfile; confirmed: ResumeProfile | null }>(`/${resume.id}/profile`);
      setView({ version: resume.version, profile: data.confirmed ?? data.profile });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível abrir a versão.");
    }
  }

  const remove = (resume: SavedResume) =>
    run(async () => {
      await resumeRequest(`/${resume.id}`, { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify({ confirm: WORD }) });
      setView(null);
      return `Versão ${resume.version} excluída.`;
    });

  const restore = (resume: SavedResume) =>
    run(async () => {
      await resumeRequest(`/${resume.id}/restore`, { method: "POST" });
      return `Versão ${resume.version} restaurada como versão atual.`;
    });

  const removeAll = (event: React.FormEvent) => {
    event.preventDefault();
    void run(async () => {
      await resumeRequest("", { method: "DELETE", headers: JSON_HEADERS, body: JSON.stringify({ confirm: word }) });
      setWord("");
      setView(null);
      return "Currículos e dados derivados excluídos.";
    });
  };

  return (
    <div className="vn-page vn-stack review">
      <h1>Gerenciar currículo</h1>
      <p><Link className="vn-link" href="/dashboard">Enviar um novo arquivo no painel</Link>. Cada envio vira uma nova versão; a mais recente é a atual.</p>
      {(message || loadError) && <p role="status">{message || loadError}</p>}
      {!resumes.length && <p>Nenhum currículo salvo.</p>}

      {resumes.map((resume, index) => (
        <article className="review__item" key={resume.id}>
          <h2>Versão {resume.version}{index === 0 ? " (atual)" : ""}</h2>
          <p>{resume.fileName} · {STATUS[resume.status]} · {new Date(resume.createdAt).toLocaleDateString("pt-BR")}{resume.confirmedAt ? " · confirmada" : ""}</p>
          {resume.optimized && <p><strong>Perfil otimizado, arquivo original.</strong> O download traz o arquivo que você enviou, sem as reescritas.</p>}
          {resume.status === "completed" && <Button size="sm" variant="secondary" onClick={() => void open(resume)}>Ver perfil</Button>}
          <a className="vn-link" href={`/api/resumes/${resume.id}/file`}>Baixar arquivo</a>
          {resume.status === "completed" && index > 0 && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void restore(resume)}>Restaurar</Button>}
          {confirming === resume.id ? (
            <div role="alertdialog" aria-label="Confirmar exclusão">
              <p>Excluir a versão {resume.version}? O arquivo e os dados lidos são apagados e não voltam.</p>
              <Button size="sm" disabled={busy} onClick={() => void remove(resume)}>Sim, excluir</Button>{" "}
              <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>Cancelar</Button>
            </div>
          ) : (
            <Button size="sm" variant="secondary" onClick={() => setConfirming(resume.id)}>Excluir versão</Button>
          )}
        </article>
      ))}

      {view && (
        <section className="review__item" aria-live="polite">
          <h2>Perfil da versão {view.version}</h2>
          {(Object.keys(PROFILE_LABELS) as (keyof ResumeProfile)[]).map((key) => (
            <div className="review__change" key={key}>
              <strong>{PROFILE_LABELS[key]}</strong>
              <p>{describeField(view.profile, key) || "(vazio)"}</p>
            </div>
          ))}
        </section>
      )}

      <section className="review__item">
        <h2>Por quanto tempo guardamos</h2>
        <p>O currículo fica guardado até você excluir uma versão, excluir tudo ou excluir sua conta. Na exclusão, o arquivo, o texto lido e os perfis são apagados na hora. Fica só um registro com o número da versão e a data, sem dados do currículo. Cópias de segurança da hospedagem, quando existirem, seguem o prazo do provedor.</p>
      </section>

      {resumes.length > 0 && (
        <form className="review__item" onSubmit={removeAll}>
          <h2>Excluir currículo e dados derivados</h2>
          <label>Apaga todas as versões. Para confirmar, digite {WORD}<input value={word} onChange={(e) => setWord(e.target.value)} /></label>
          <Button type="submit" disabled={busy || word !== WORD}>Excluir tudo</Button>
        </form>
      )}
    </div>
  );
}
