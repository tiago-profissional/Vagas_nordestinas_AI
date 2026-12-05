import { useEffect } from "react";
import { recordJobViewApi } from "../services/jobs/jobsApi.js";

function hasLocalSession() {
  try {
    return Boolean(localStorage.getItem("user"));
  } catch {
    return false;
  }
}

/**
 * Card #55: registra no histórico que o usuário abriu esta vaga.
 * Só chama a API se houver sessão; o servidor ainda confere o login e o
 * consentimento "history" antes de gravar. Falhas são silenciosas: o
 * histórico nunca atrapalha a leitura da vaga.
 */
export default function useRecordJobView(job) {
  const jobId = job?.id === undefined || job?.id === null ? "" : String(job.id);

  useEffect(() => {
    if (!jobId || !hasLocalSession()) return;
    recordJobViewApi(job).catch(() => {});
    // Registra uma vez por vaga aberta, não a cada nova renderização.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);
}
