import "./ai-mode.css";

export type AiModeValue = "python" | "ai" | "rules" | "template";

const INFO: Record<AiModeValue, { label: string; hint: string }> = {
  python: { label: "Calculado pelo serviço de IA", hint: "A nota mistura os termos da vaga com a semelhança entre os textos." },
  ai: { label: "Escrito pela IA e conferido", hint: "O texto da IA passou pelas travas contra invenção antes de aparecer aqui." },
  rules: { label: "Modo por regras, sem IA", hint: "Nenhum texto seu foi enviado à IA: o resultado vem de regras fixas." },
  template: { label: "Modelo montado com seus dados, sem IA", hint: "Nenhum texto seu foi enviado à IA: o modelo junta dados do seu currículo e da vaga." },
};

/** Mostra de onde veio o resultado: serviço de IA (Python), IA conferida ou regras sem IA. */
export default function AiMode({ mode }: { mode?: AiModeValue | null }) {
  if (!mode || !(mode in INFO)) return null;
  const { label, hint } = INFO[mode];
  return (
    <span className="ai-mode" data-mode={mode} title={hint}>
      {label}
      <span className="ai-mode__hint"> {hint}</span>
    </span>
  );
}
