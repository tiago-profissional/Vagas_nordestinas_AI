import { getSourceCredit } from "../lib/source-credit";
import "./SourceCredit.css";

type Props = { source?: string | null; sourceUrl?: string | null; url?: string | null };

// Crédito exigido por Jobicy, Himalayas, Remote OK e We Work Remotely em cada
// vaga exibida, só com texto (a Remote OK não autoriza o uso do logotipo).
// O rel não pode ter "nofollow"; sem "noreferrer", a fonte vê a visita que enviamos.
export default function SourceCredit(props: Props) {
  const credit = getSourceCredit(props);
  if (!credit) return null;
  return (
    <a className="source-credit" href={credit.href} target="_blank" rel="noopener" title={`Ver a vaga original em ${credit.name} (abre em nova aba)`}>
      <span>Fonte:</span> {credit.name}
    </a>
  );
}
