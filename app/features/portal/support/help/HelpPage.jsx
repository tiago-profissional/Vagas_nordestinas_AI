import { HELP_ARTICLES } from "@/app/lib/help-articles";
import { isUsable } from "@/app/lib/help-search";
import Headers from "../../shared/Headers.jsx";
import Footer from "../../shared/Footer.jsx";
import { Link } from "../../shared/navigation/router";
import "../../styles/support/SupportWidget.css";

export default function HelpPage({ slug }) {
  const article = HELP_ARTICLES.find((a) => a.slug === slug);
  return (
    <>
      <Headers />
      <main className="help-page">
        {slug && <p><Link to="/ajuda">← Todos os artigos</Link></p>}
        {!slug && (
          <>
            <h1>Artigos de ajuda</h1>
            <ul>{HELP_ARTICLES.filter((a) => isUsable(a)).map((a) => <li key={a.slug}><Link to={`/ajuda/${a.slug}`}>{a.title}</Link></li>)}</ul>
          </>
        )}
        {slug && !article && <h1>Artigo não encontrado</h1>}
        {article && (
          <article>
            <h1>{article.title}</h1>
            {!isUsable(article) && <p role="alert">Este artigo está desatualizado.</p>}
            {article.paragraphs.map((text) => <p key={text}>{text}</p>)}
            <p><small>Versão {article.version}, revisado em {article.reviewedAt.split("-").reverse().join("/")}.</small></p>
          </article>
        )}
        <p>Não resolveu? <Link to="/relatar-problema">Abra um chamado</Link>.</p>
      </main>
      <Footer />
    </>
  );
}
