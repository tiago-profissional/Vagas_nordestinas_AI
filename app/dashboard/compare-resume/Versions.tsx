"use client";

import { useState } from "react";

import type { ProfileChange } from "../../lib/resume-profile";
import { resumeRequest, type SavedResume } from "../../store/useCVStore";
import Changes from "./Changes";

export default function Versions({ currentId, resumes }: { currentId: number; resumes: SavedResume[] }) {
  const [changes, setChanges] = useState<ProfileChange[] | null>(null);
  const [error, setError] = useState("");
  const others = resumes.filter((r) => r.id !== currentId && r.status === "completed");

  async function compare(id: string) {
    setChanges(null);
    setError("");
    if (!id) return;
    try {
      setChanges((await resumeRequest<{ changes: ProfileChange[] }>(`/${currentId}/diff?with=${id}`)).changes);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível comparar.");
    }
  }

  if (!others.length) return null;
  return (
    <section className="review">
      <h2>Antes e depois entre versões</h2>
      <label>
        Comparar a versão atual com
        <select defaultValue="" onChange={(e) => void compare(e.target.value)}>
          <option value="">Escolha uma versão</option>
          {others.map((r) => <option key={r.id} value={r.id}>Versão {r.version}: {r.fileName}</option>)}
        </select>
      </label>
      {error && <p role="alert" className="vn-field-error">{error}</p>}
      {changes && <Changes changes={changes} />}
    </section>
  );
}
