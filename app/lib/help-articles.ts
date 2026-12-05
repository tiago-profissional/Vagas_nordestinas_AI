/**
 * Card #72: artigos de ajuda aprovados (conteúdo público sobre o uso do
 * portal). A busca só responde com trechos daqui. Ao mudar uma tela, atualize
 * o texto e `reviewedAt`; artigo sem revisão há mais de 1 ano ou marcado como
 * "outdated" deixa de ser usado.
 */
export type HelpArticle = {
  slug: string;
  title: string;
  keywords: string[];
  paragraphs: string[];
  version: number;
  reviewedAt: string;
  status: "published" | "outdated";
};

const article = (slug: string, title: string, keywords: string[], paragraphs: string[]): HelpArticle => ({
  slug, title, keywords, paragraphs, version: 1, reviewedAt: "2026-12-05", status: "published",
});

export const HELP_ARTICLES: HelpArticle[] = [
  article("criar-conta", "Como criar uma conta", ["cadastro", "cadastrar", "registrar", "inscrever"], [
    "Abra a tela Criar Conta, informe nome, e-mail e uma senha e continue. A segunda etapa tem informações adicionais, que são opcionais.",
    "A senha precisa ter pelo menos 8 caracteres. Cada e-mail só pode ter uma conta.",
  ]),
  article("recuperar-senha", "Esqueci minha senha", ["senha", "recuperar", "redefinir", "acesso", "entrar", "login"], [
    "Na tela Entrar, clique em Esqueceu a senha e informe o e-mail da conta. Se o e-mail estiver cadastrado, você recebe um link para criar uma senha nova.",
    "O link de recuperação vale por 30 minutos. Se expirar, peça outro.",
  ]),
  article("buscar-vagas", "Como buscar vagas", ["busca", "pesquisar", "procurar", "filtro", "remoto", "cidade", "vaga"], [
    "Na página inicial, digite o cargo ou a empresa no campo de busca e, se quiser, a cidade ou o estado.",
    "Você pode filtrar por vagas apenas remotas e pelo tipo de contratação, meio período ou tempo integral. O botão Limpar filtros volta à lista completa.",
  ]),
  article("candidatura", "Como me candidatar e acompanhar candidaturas", ["candidatar", "candidatura", "inscricao", "aplicar", "acompanhar", "status"], [
    "Abra a vaga e clique em Candidatar-se. A candidatura continua no site ou no contato indicado pela empresa, e o portal guarda o registro em Minhas Candidaturas.",
    "É preciso estar com a conta aberta para registrar a candidatura. Em Minhas Candidaturas você acompanha o que registrou.",
  ]),
  article("perfil", "Como editar meu perfil", ["perfil", "dados", "foto", "telefone", "habilidades", "preferencias"], [
    "Entre na sua conta e abra o Perfil. Lá você edita dados pessoais, foto e preferências profissionais, e depois clica em Salvar alterações.",
  ]),
  article("curriculo", "Como enviar meu currículo para análise", ["curriculo", "cv", "pdf", "docx", "upload", "analise", "arquivo"], [
    "Abra o painel de currículo, escolha um arquivo PDF ou DOCX com até 5 MB e envie. É preciso estar com a conta aberta.",
    "Use um documento com texto selecionável. Fotos ou imagens do currículo podem não ser lidas.",
  ]),
  article("excluir-conta", "Como excluir minha conta", ["excluir", "apagar", "deletar", "remover", "conta", "dados", "privacidade", "lgpd"], [
    "Abra o Perfil, vá até Excluir conta e confirme. A exclusão remove sua conta, currículos, vagas, candidaturas e chamados associados e não pode ser desfeita.",
  ]),
  article("abrir-chamado", "Como abrir um chamado de suporte", ["chamado", "suporte", "problema", "erro", "reclamacao", "contato", "atendimento", "ticket"], [
    "Use o botão de ajuda ou a tela Relatar problema. Informe título, categoria e uma descrição com pelo menos 20 caracteres. É preciso estar com a conta aberta.",
  ]),
  article("termos-privacidade", "Termos de uso e política de privacidade", ["termos", "politica", "privacidade", "lgpd", "dados", "regras"], [
    "Os Termos de Uso e a Política de Privacidade estão disponíveis em páginas próprias, com link no rodapé do portal.",
  ]),
];
