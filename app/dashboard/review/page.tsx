"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import { resumeRequest, useCVStore } from "../../store/useCVStore";
import ReviewForm, { type ProfileData } from "./ReviewForm";
import "./review.css";

export default function ReviewPage() {
  const resume = useCVStore((state) => state.resume);
  const hasCV = useCVStore((state) => state.hasCV);
  const isLoading = useCVStore((state) => state.isLoading);
  const loadError = useCVStore((state) => state.error);
  const loadCurrent = useCVStore((state) => state.loadCurrent);
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const id = hasCV ? resume?.id : undefined;

  useEffect(() => {
    if (!useCVStore.getState().resume) void loadCurrent();
  }, [loadCurrent]);

  useEffect(() => {
    if (!id) return undefined;
    let active = true;
    resumeRequest<ProfileData>(`/${id}/profile`)
      .then((result) => { if (active) { setData(result); setError(""); } })
      .catch((failure: Error) => { if (active) setError(failure.message); });
    return () => { active = false; };
  }, [id, reloadKey]);

  return (
    <div className="vn-page vn-stack">
      <h1>Revisar e confirmar o perfil</h1>
      <p>Corrija o que foi lido do currículo. Nada é usado antes de você confirmar, e o arquivo original não muda.</p>
      {(error || loadError) && <p role="alert" className="vn-field-error">{error || loadError}</p>}
      {!id && (
        <p>
          {isLoading ? "Processando o currículo..." : "Nenhum currículo pronto para revisar."} <Link className="vn-link" href="/dashboard">Voltar ao painel</Link>
        </p>
      )}
      {id && data && data.resume.id === id ? (
        <ReviewForm key={`${id}-${data.revision}-${reloadKey}`} data={data} onSaved={setData} />
      ) : (
        id && !error && <p role="status">Carregando perfil...</p>
      )}
      {error && id && <Button size="sm" onClick={() => setReloadKey((key) => key + 1)}>Recarregar</Button>}
    </div>
  );
}
