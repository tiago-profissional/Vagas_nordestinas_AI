import { useState } from "react";
import toast from "react-hot-toast";
import { Share2 } from "lucide-react";

/** Link público e canônico da vaga. Só o id da vaga entra na URL. */
export function buildJobShareUrl(jobId) {
  return `${window.location.origin}/portal/jobs/${encodeURIComponent(String(jobId))}`;
}

async function copyText(text) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  // Fallback para navegadores sem a Clipboard API (ou fora de HTTPS).
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  try {
    return document.execCommand("copy");
  } finally {
    area.remove();
  }
}

/**
 * Card #53: compartilhar vaga. Usa o menu nativo do aparelho (Web Share API)
 * quando existe; senão copia o link.
 */
export default function ShareJobButton({ job, className = "" }) {
  const [busy, setBusy] = useState(false);
  const jobId = job?.id === undefined || job?.id === null ? "" : String(job.id);

  // Vagas de empregador ainda não são públicas: o link não abriria para outros.
  if (!jobId || jobId.startsWith("employer-")) return null;

  async function share() {
    if (busy) return;
    setBusy(true);
    const url = buildJobShareUrl(jobId);
    const title = job.title || "Vaga";
    const company = job.company || job.posted_by || "";
    const text = company ? `${title} · ${company}` : title;
    try {
      if (typeof navigator.share === "function") {
        try {
          await navigator.share({ title, text, url });
          return;
        } catch (error) {
          if (error?.name === "AbortError") return; // usuário fechou o menu
          // outros erros: tenta copiar o link
        }
      }
      if (await copyText(url)) {
        toast.success("Link da vaga copiado.");
      } else {
        toast.error(`Não foi possível copiar. Link: ${url}`, { duration: 8000 });
      }
    } catch {
      toast.error(`Não foi possível copiar. Link: ${url}`, { duration: 8000 });
    } finally {
      setBusy(false);
    }
  }

  return (
    <button
      type="button"
      className={`jd-share-btn ${className}`.trim()}
      onClick={share}
      disabled={busy}
      aria-label={`Compartilhar a vaga ${job.title || ""}`}
    >
      <Share2 size={18} aria-hidden="true" />
      <span>Compartilhar</span>
    </button>
  );
}
