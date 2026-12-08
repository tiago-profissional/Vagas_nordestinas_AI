"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Button } from "../../components/ui/Button";
import "./shared31.css";

const TYPE = "resume_ai";

/** Pede, e permite retirar, a autorização para o currículo ir ao Google Gemini. */
export default function AiConsent() {
  // null = ainda não sabemos (ou a pessoa não entrou): não mostra nada.
  const [granted, setGranted] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/consents", { credentials: "same-origin", cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        if (response.ok) setGranted(Boolean((await response.json()).consents?.[TYPE]?.granted));
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  async function change(next: boolean) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/consents", {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: TYPE, granted: next }),
      });
      if (!response.ok) throw new Error();
      setGranted(next);
    } catch {
      setError("Não foi possível salvar sua escolha. Tente de novo.");
    } finally {
      setBusy(false);
    }
  }

  if (granted === null) return null;

  return (
    <section className="f31__card" aria-label="Autorização para usar inteligência artificial">
      <h2>{granted ? "Uso de IA autorizado" : "Usar inteligência artificial no seu currículo?"}</h2>
      <p>
        {granted
          ? "Seu currículo pode ser enviado ao Google Gemini para análise, otimização e carta."
          : "Se você autorizar, o Google Gemini recebe o currículo inteiro na análise (com nome e contatos) e trechos dele na otimização e na carta. Sem autorização, nada é enviado: o DOCX é lido por regras e o PDF não é lido."}{" "}
        <Link className="vn-link" href="/portal/politica-de-privacidade">Política de Privacidade</Link>
      </p>
      <Button size="sm" variant={granted ? "secondary" : undefined} disabled={busy} onClick={() => void change(!granted)}>
        {granted ? "Retirar autorização" : "Sim, autorizar"}
      </Button>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
