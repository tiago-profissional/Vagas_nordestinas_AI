import "../styles/admin/dashboardJobs.css";

/**
 * Marca o registro de uma vaga que saiu do ar (pausada, arquivada ou apagada pelo
 * recrutador). O registro continua no histórico de quem salvou ou se candidatou.
 */
export default function ClosedJobBadge() {
  return (
    <span
      className="vn-closed-badge"
      title="O recrutador encerrou esta vaga. Seu registro continua aqui."
    >
      Vaga encerrada
    </span>
  );
}
