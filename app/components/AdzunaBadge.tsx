import Image from "next/image";
import "./AdzunaBadge.css";

// Atribuição exigida pelos termos da API da Adzuna em cada anúncio exibido:
// "Jobs by Adzuna", com link para o site local e o logo oficial (mínimo 116x23).
// O logo é o publicado em developer.adzuna.com, na proporção original.
export default function AdzunaBadge() {
  return (
    <a className="adzuna-badge" href="https://www.adzuna.com.br" target="_blank" rel="noopener noreferrer">
      <span>Jobs by</span>
      <Image src="/adzuna-logo.png" alt="Adzuna" width={116} height={31} unoptimized />
    </a>
  );
}
