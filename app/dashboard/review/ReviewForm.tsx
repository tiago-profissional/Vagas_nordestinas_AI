"use client";

import { useState } from "react";

import { Button } from "../../components/ui/Button";
import { diffProfiles, PROFILE_LABELS, type ResumeProfile } from "../../lib/resume-profile";
import { resumeRequest, useCVStore, type SavedResume } from "../../store/useCVStore";

export type ProfileData = { resume: SavedResume; profile: ResumeProfile; confirmed: ResumeProfile | null; revision: number };

type ListKey = "experience" | "education" | "projects";
type Item = Record<string, string | boolean>;

const LISTS: Record<ListKey, [string, string][]> = {
  experience: [["title", "Cargo"], ["company", "Empresa"], ["period", "Período"], ["description", "O que fez"]],
  education: [["course", "Curso"], ["institution", "Instituição"], ["period", "Período"]],
  projects: [["name", "Nome"], ["description", "Descrição"]],
};
const SCALARS = ["name", "email", "phone", "location", "totalExperience"] as const;
const splitList = (text: string) => text.split(/[\n,;]/).map((s) => s.trim()).filter(Boolean);

export default function ReviewForm({ data, onSaved }: { data: ProfileData; onSaved: (data: ProfileData) => void }) {
  const [draft, setDraft] = useState<ResumeProfile>(data.confirmed ?? data.profile);
  const [skills, setSkills] = useState(draft.skills.join(", "));
  const [languages, setLanguages] = useState(draft.languages.join(", "));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const loadCurrent = useCVStore((state) => state.loadCurrent);

  const edited: ResumeProfile = { ...draft, skills: splitList(skills), languages: splitList(languages) };
  const changes = diffProfiles(data.profile, edited);

  const set = (key: keyof ResumeProfile, value: unknown) => setDraft((current) => ({ ...current, [key]: value }));
  const setItem = (key: ListKey, index: number, field: string, value: string | boolean) =>
    set(key, (draft[key] as unknown as Item[]).map((item, i) => (i === index ? { ...item, [field]: value } : item)));

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const saved = await resumeRequest<ProfileData>(`/${data.resume.id}/profile`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ profile: edited, confirm: true, revision: data.revision }),
      });
      onSaved(saved);
      void loadCurrent();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Não foi possível confirmar.");
      setSaving(false);
    }
  }

  return (
    <form className="review" onSubmit={confirm}>
      {data.confirmed && <p role="status">Perfil confirmado ✓ (revisão {data.revision}). Você pode ajustar e confirmar de novo.</p>}

      <div className="review__grid">
        {SCALARS.map((key) => (
          <label key={key}>
            {PROFILE_LABELS[key]}
            <input value={draft[key]} onChange={(e) => set(key, e.target.value)} />
          </label>
        ))}
      </div>
      <label>Resumo<textarea rows={4} value={draft.summary} onChange={(e) => set("summary", e.target.value)} /></label>
      <label>Habilidades (separe por vírgula)<textarea rows={3} value={skills} onChange={(e) => setSkills(e.target.value)} /></label>
      <label>Idiomas (separe por vírgula)<textarea rows={2} value={languages} onChange={(e) => setLanguages(e.target.value)} /></label>

      {(Object.keys(LISTS) as ListKey[]).map((key) => (
        <fieldset key={key}>
          <legend>{PROFILE_LABELS[key]}</legend>
          {(draft[key] as unknown as Item[]).map((item, index) => (
            <div className="review__item" key={index}>
              {LISTS[key].map(([field, label]) => (
                <label key={field}>
                  {label}
                  {field === "description" ? (
                    <textarea rows={3} value={String(item[field])} onChange={(e) => setItem(key, index, field, e.target.value)} />
                  ) : (
                    <input value={String(item[field])} onChange={(e) => setItem(key, index, field, e.target.value)} />
                  )}
                </label>
              ))}
              {key === "experience" && (
                <label className="review__check">
                  <input type="checkbox" checked={item.current === true} onChange={(e) => setItem(key, index, "current", e.target.checked)} />
                  Trabalho atual
                </label>
              )}
              <Button size="sm" variant="secondary" onClick={() => set(key, draft[key].filter((_, i) => i !== index))}>Remover</Button>
            </div>
          ))}
          <Button
            size="sm"
            variant="secondary"
            onClick={() => set(key, [...draft[key], Object.fromEntries([...LISTS[key].map(([f]) => [f, ""]), ...(key === "experience" ? [["current", false]] : [])])])}
          >
            Adicionar
          </Button>
        </fieldset>
      ))}

      <section aria-live="polite">
        <h2>Antes e depois</h2>
        {changes.length === 0 ? (
          <p>Nenhuma mudança em relação ao que foi lido do currículo.</p>
        ) : (
          changes.map((change) => (
            <div className="review__change" key={change.field}>
              <h3>{change.label}</h3>
              <div><strong>Lido do currículo</strong><p>{change.before || "(vazio)"}</p></div>
              <div><strong>Como vai ficar</strong><p>{change.after || "(vazio)"}</p></div>
            </div>
          ))
        )}
      </section>

      {message && <p role="alert" className="vn-field-error">{message}</p>}
      <Button type="submit" disabled={saving}>{saving ? "Salvando..." : "Confirmar perfil"}</Button>
    </form>
  );
}
