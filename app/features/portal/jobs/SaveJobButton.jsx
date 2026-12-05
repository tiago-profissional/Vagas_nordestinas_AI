import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Bookmark, BookmarkCheck } from "lucide-react";
import {
  fetchSavedJobsApi,
  getSavedJobKey,
  removeSavedJobApi,
  saveJobApi,
  savedJobKeyOf,
} from "../services/jobs/jobsApi.js";
import { useNavigate } from "../shared/navigation/router";

/**
 * Botão "Salvar vaga" (card #52). Descobre sozinho se a vaga já está salva.
 * Sem sessão, o clique leva para o login.
 */
export default function SaveJobButton({ job, className = "" }) {
  const navigate = useNavigate();
  const jobKey = job ? getSavedJobKey(job) : "";
  // savedState guarda a chave da vaga a que se refere, para não mostrar
  // o estado de uma vaga anterior quando o usuário troca de vaga.
  const [savedState, setSavedState] = useState({ key: "", savedId: null, ready: false });
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!jobKey) return undefined;
    const controller = new AbortController();
    fetchSavedJobsApi({ signal: controller.signal })
      .then((savedJobs) => {
        const match = savedJobs.find((item) => savedJobKeyOf(item) === jobKey);
        setSavedState({ key: jobKey, savedId: match ? match.id : null, ready: true });
      })
      .catch((error) => {
        if (error?.name === "AbortError") return;
        // 401 = visitante sem login; outros erros: o botão continua utilizável.
        setSavedState({ key: jobKey, savedId: null, ready: true });
      });
    return () => controller.abort();
  }, [jobKey]);

  if (!job) return null;

  const current = savedState.key === jobKey ? savedState : { savedId: null, ready: false };
  const isSaved = current.savedId !== null;

  async function toggle() {
    if (pending) return;
    setPending(true);
    try {
      if (isSaved) {
        await removeSavedJobApi(current.savedId);
        setSavedState({ key: jobKey, savedId: null, ready: true });
        toast.success("Vaga removida das salvas.");
      } else {
        const saved = await saveJobApi(job);
        setSavedState({ key: jobKey, savedId: saved.id, ready: true });
        toast.success("Vaga salva. Veja em Vagas Salvas.");
      }
    } catch (error) {
      if (error?.status === 401) {
        toast.error("Entre na sua conta para salvar vagas.");
        navigate("/login");
      } else if (error?.status === 404 && isSaved) {
        // Já tinha sido removida em outra aba.
        setSavedState({ key: jobKey, savedId: null, ready: true });
      } else {
        toast.error(error?.message || "Não foi possível salvar a vaga.");
      }
    } finally {
      setPending(false);
    }
  }

  const Icon = isSaved ? BookmarkCheck : Bookmark;
  const label = pending
    ? "Salvando..."
    : isSaved
      ? "Vaga salva"
      : "Salvar vaga";

  return (
    <button
      type="button"
      className={`jd-save-btn${isSaved ? " jd-save-btn--saved" : ""} ${className}`.trim()}
      onClick={toggle}
      disabled={pending || !current.ready}
      aria-pressed={isSaved}
      aria-label={
        isSaved
          ? `Remover a vaga ${job.title || ""} das salvas`
          : `Salvar a vaga ${job.title || ""}`
      }
    >
      <Icon size={18} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
