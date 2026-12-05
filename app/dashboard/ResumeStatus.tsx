"use client";

import { FileText } from "lucide-react";
import Link from "next/link";

import { Button } from "../components/ui/Button";
import { useCVStore } from "../store/useCVStore";

const STEPS = {
  queued: ["Currículo na fila ⏳", "Recebemos o arquivo. O processamento começa em instantes."],
  processing: ["Lendo seu currículo ⚙️", "Isso costuma levar menos de um minuto. Pode sair da página: o resultado fica salvo."],
};

export function ResumeStatus() {
  const { hasCV, cvData, resume, retry, isLoading } = useCVStore();

  let title = "Nenhum currículo enviado ainda";
  let description = "Envie seu currículo para receber análises personalizadas e recomendações.";
  if (resume?.status === "queued" || resume?.status === "processing") {
    [title, description] = STEPS[resume.status];
  } else if (resume?.status === "failed") {
    title = "Não foi possível ler o currículo";
    description = resume.errorMessage ?? "Tente enviar o arquivo novamente.";
  } else if (hasCV && cvData) {
    title = "Currículo salvo e lido ✓";
    description = `${cvData.name ? `Boas-vindas, ${cvData.name}! ` : ""}Confira abaixo o que foi encontrado.`;
  }

  return (
    <section className="vn-card vn-state" aria-live="polite">
      <div className="vn-card-icon vn-card-icon--lg" aria-hidden="true">
        <FileText size={32} strokeWidth={2.3} />
      </div>
      <h2 className="vn-card-title vn-card-title--lg">{title}</h2>
      <p className="vn-description">{description}</p>
      {resume && <p className="vn-note">{resume.fileName} · versão {resume.version}</p>}
      {resume?.status === "completed" && (
        <Link className="vn-link" href="/dashboard/review">
          {resume.confirmedAt ? "Revisar perfil (confirmado)" : "Revisar e confirmar o perfil"}
        </Link>
      )}
      {resume?.status === "completed" && (
        <Link className="vn-link" href="/dashboard/compare-resume">Comparar com uma vaga</Link>
      )}
      {resume && (
        <Link className="vn-link" href="/dashboard/versions">Gerenciar versões e excluir</Link>
      )}
      {resume?.status === "failed" && resume.canRetry && (
        <Button size="sm" onClick={() => void retry()} disabled={isLoading}>
          Tentar de novo
        </Button>
      )}
    </section>
  );
}
