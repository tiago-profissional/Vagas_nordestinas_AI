"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";

import type { SavedResume } from "../../store/useCVStore";
import "./shared31.css";

/** Só mostra o conteúdo para quem entrou e tem currículo confirmado (o mais recente). */
export default function ConfirmedResume({ title, children }: { title: string; children: (resume: SavedResume) => ReactNode }) {
  const [state, setState] = useState<{ status: "loading" | "login" | "none" | "error" | "ready"; resume?: SavedResume }>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/resumes", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.status === 401) return setState({ status: "login" });
        const data = await response.json();
        if (!response.ok) return setState({ status: "error" });
        const resume = (data.resumes as SavedResume[]).find((r) => r.confirmedAt);
        setState(resume ? { status: "ready", resume } : { status: "none" });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error" });
      });
    return () => controller.abort();
  }, []);

  return (
    <div className="vn-page vn-stack f31">
      <h1 className="vn-title">{title}</h1>
      {state.status === "loading" && <p>Carregando...</p>}
      {state.status === "error" && <p role="alert">Não foi possível carregar seu currículo agora.</p>}
      {state.status === "login" && <p>Entre na sua conta para continuar. <Link className="vn-link" href="/portal/login">Entrar</Link></p>}
      {state.status === "none" && (
        <p>
          Envie seu currículo e confirme as informações lidas. <Link className="vn-link" href="/dashboard">Enviar currículo</Link>
          {" · "}
          <Link className="vn-link" href="/dashboard/review">Revisar e confirmar</Link>
        </p>
      )}
      {state.status === "ready" && children(state.resume!)}
    </div>
  );
}
