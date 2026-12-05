"use client";

import { useState } from "react";
import { Target } from "lucide-react";

import Card from "../components/ui/Card";
import { Modal } from "../components/ui/Modal";
import type { ResumeScore } from "../lib/resume-score";

export function ScoreCard({ analysis }: { analysis: ResumeScore | null | undefined }) {
  const [isModalOpen, setIsModalOpen] = useState(false);

  return (
    <>
      <Card variant="dashboard" className="vn-card--clip">
        <div className="vn-card-body">
          <div className="vn-card-heading">
            <div className="vn-card-icon vn-card-icon--round" aria-hidden="true">
              <Target size={22} />
            </div>
            <h2 className="vn-card-title">Estrutura do currículo</h2>
          </div>

          {analysis ? (
            <div className="vn-score-panel">
              <div className="vn-score-body">
                <div className="vn-ring">
                  <div>
                    <p className="vn-ring__value">{analysis.total}</p>
                    <p className="vn-ring__max">/100</p>
                  </div>
                </div>
                <div className="vn-score-text">
                  {analysis.groups.map((group) => (
                    <label key={group.key} className="vn-text" style={{ display: "block" }}>
                      {group.label}: {group.points} de {group.max}
                      <progress value={group.points} max={group.max} style={{ width: "100%" }} />
                    </label>
                  ))}
                  <button type="button" className="vn-link" onClick={() => setIsModalOpen(true)}>
                    Ver cálculo e {analysis.gaps.length} ponto(s) a melhorar
                  </button>
                </div>
              </div>
              <p className="vn-note">{analysis.disclaimer}</p>
            </div>
          ) : (
            <p className="vn-empty">Envie seu currículo para ver a nota de estrutura e o que melhorar.</p>
          )}
        </div>
      </Card>

      <Modal isOpen={isModalOpen && Boolean(analysis)} title="Como a nota foi calculada" onClose={() => setIsModalOpen(false)}>
        {analysis && (
          <div className="vn-stack">
            <p className="vn-note">{analysis.disclaimer}</p>
            {analysis.groups.map((group) => (
              <section key={group.key}>
                <h3 className="vn-subtitle">{group.label}: {group.points}/{group.max}</h3>
                <ul className="vn-bullets">
                  {group.items.map((item) => (
                    <li key={item.label}>{item.label}: {item.points}/{item.max}</li>
                  ))}
                </ul>
              </section>
            ))}
            <section className="vn-stack vn-stack--sm">
              <h3 className="vn-subtitle">Pontos a melhorar</h3>
              {analysis.gaps.length === 0 && <p className="vn-text">Nenhum ponto estrutural encontrado.</p>}
              {analysis.gaps.map((gap, index) => (
                <article className="vn-entry" key={index}>
                  <p className="vn-text"><strong>{gap.problem}</strong></p>
                  {gap.excerpt && <p className="vn-muted">Trecho: “{gap.excerpt}”</p>}
                  <p className="vn-muted">Por quê: {gap.why}</p>
                  <p className="vn-text">Sugestão: {gap.suggestion}</p>
                </article>
              ))}
            </section>
          </div>
        )}
      </Modal>
    </>
  );
}
