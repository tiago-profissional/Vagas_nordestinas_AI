import { Link } from "./navigation/router";
import "../styles/shared/About.css";

export default function About() {
  return (
    <>
      <main className="about-page">
        <section className="about-container">
          <h1 className="about-title">Sobre o Vagas Nordestinas</h1>

          <p className="about-description">
            O Vagas Nordestinas é um portal de vagas de emprego de todas as
            áreas, com um olhar especial para o Nordeste. Nele você busca vagas,
            salva as que interessam, acompanha suas candidaturas e prepara o
            currículo. É também um projeto de portfólio.
          </p>

          <div className="about-grid">
            <div className="about-card">
              <h2>Para quem procura trabalho</h2>
              <ul>
                <li>Busca por palavra, local, área, modalidade, nível e contrato</li>
                <li>Vagas salvas e acompanhamento das candidaturas</li>
                <li>Currículo em PDF ou DOCX, com revisão do que foi lido</li>
                <li>Comparação do currículo com as vagas</li>
                <li>Sugestões de texto e carta de apresentação</li>
                <li>Assistente de ajuda e chamados de suporte</li>
              </ul>
            </div>

            <div className="about-card">
              <h2>Tecnologias</h2>
              <ul>
                <li>Next.js e React</li>
                <li>TypeScript</li>
                <li>MySQL / MariaDB</li>
                <li>Google Gemini, só com a sua autorização</li>
                <li>CSS</li>
              </ul>
            </div>
          </div>

          <div className="about-extra">
            <div className="about-section">
              <h2>De onde vêm as vagas</h2>
              <p>
                As vagas da busca são coletadas de fontes externas, como a
                Adzuna, e a candidatura acontece no site ou no contato indicado
                em cada uma. Muitas não informam modalidade, nível ou tipo de
                contrato: nesses casos o portal não preenche a informação por
                conta própria.
              </p>
            </div>

            <div className="about-section">
              <h2>Inteligência artificial e seus dados</h2>
              <p>
                O currículo só é enviado ao Google Gemini se você autorizar, e
                a autorização pode ser retirada quando quiser. Notas e sugestões
                são um apoio e não garantem contratação. Os detalhes estão na{" "}
                <Link to="/politica-de-privacidade">Política de Privacidade</Link>.
              </p>
            </div>

            <div className="about-section">
              <h2>Arquitetura</h2>
              <p>
                Uma aplicação Next.js reúne as telas e as rotas de API, que
                gravam e consultam um banco MySQL. As páginas usam uma política
                de segurança de conteúdo (CSP) e o acesso administrativo é
                conferido no servidor.
              </p>
            </div>

            <div className="about-section">
              <h2>Meu Papel</h2>
              <p>
                Sou responsável pelo desenvolvimento da aplicação: telas, rotas
                de API, banco de dados, segurança e os recursos de inteligência
                artificial.
              </p>
            </div>

            <div className="about-section">
              <h2>Links</h2>
              <div className="about-links">
                <a
                  href="https://github.com/tiago-profissional/Vagas_nordestinas_AI"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Repositório no GitHub
                </a>

                <Link to="/ajuda">Artigos de ajuda</Link>
              </div>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
