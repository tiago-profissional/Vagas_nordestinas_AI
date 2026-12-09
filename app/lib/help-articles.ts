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

const article = (slug: string, title: string, keywords: string[], paragraphs: string[], version = 1): HelpArticle => ({
  slug, title, keywords, paragraphs, version, reviewedAt: "2026-12-08", status: "published",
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
  article("buscar-vagas", "Como buscar vagas", ["busca", "pesquisar", "procurar", "filtro", "remoto", "cidade", "vaga", "area"], [
    "Na página inicial, digite o cargo ou a empresa no campo de busca e, se quiser, a cidade ou o estado.",
    "Você pode filtrar por vagas remotas e pelo tipo de contratação, meio período ou tempo integral. O botão Limpar filtros volta à lista completa.",
    "Muitas vagas não informam modalidade, senioridade ou tipo de contrato. Por isso, cada um desses filtros tem a opção Incluir vagas que não informam, ligada por padrão. Desmarque para ver só as vagas que informam o que você escolheu.",
    "Em Mais filtros há modalidade, senioridade, tipo de contrato, estado, cidade, área, data de publicação e fonte. O filtro de área aparece quando as vagas têm essa informação. Em Ordenar por você escolhe a ordem da lista.",
  ], 4),
  article("candidatura", "Como me candidatar e acompanhar candidaturas", ["candidatar", "candidatura", "inscricao", "aplicar", "acompanhar", "status"], [
    "Abra a vaga e clique em Candidatar-se. A candidatura continua no site ou no contato indicado pela empresa, e o portal guarda o registro em Minhas Candidaturas.",
    "É preciso estar com a conta aberta para registrar a candidatura. Ela começa como Preparada até você confirmar o envio.",
    "Em Minhas Candidaturas você acompanha e atualiza o andamento: Preparada, Enviada, Em análise, Entrevista, Aprovada, Rejeitada ou Retirada. O portal não recebe essa informação da empresa.",
  ], 2),
  article("perfil", "Como editar meu perfil", ["perfil", "dados", "foto", "telefone", "habilidades", "preferencias"], [
    "Entre na sua conta e abra o Perfil. Lá você edita dados pessoais, foto e preferências profissionais, e depois clica em Salvar alterações.",
    "Você também pode informar senioridade, idiomas e pretensão salarial mensal. São opcionais, e a pretensão salarial só você vê.",
  ], 2),
  article("curriculo", "Como enviar meu currículo para análise", ["curriculo", "cv", "pdf", "docx", "upload", "analise", "arquivo"], [
    "Abra Meu currículo, escolha um arquivo PDF ou DOCX com até 5 MB e envie. É preciso estar com a conta aberta.",
    "Use um documento com texto selecionável. Fotos ou imagens do currículo podem não ser lidas.",
    "A inteligência artificial (Google Gemini) só recebe o currículo se você autorizar na própria tela. Sem autorização, o DOCX é lido por regras e o PDF não é lido.",
    "Depois da leitura, revise e confirme o perfil encontrado. Comparar com vaga e Otimizar currículo usam o perfil confirmado.",
  ], 3),
  article("excluir-conta", "Como excluir minha conta", ["excluir", "apagar", "deletar", "remover", "conta", "dados", "privacidade", "lgpd"], [
    "Abra o Perfil, vá até Excluir conta e confirme. A exclusão remove sua conta, currículos, vagas salvas ou publicadas por você, candidaturas e chamados e não pode ser desfeita.",
  ], 2),
  article("abrir-chamado", "Como abrir um chamado de suporte", ["chamado", "suporte", "problema", "erro", "reclamacao", "contato", "atendimento", "ticket"], [
    "Use o botão de ajuda ou a tela Relatar problema. Informe título, categoria e uma descrição com pelo menos 20 caracteres. É preciso estar com a conta aberta.",
  ]),
  article("salvar-vaga", "Como salvar uma vaga", ["salvar", "salva", "salvo", "salvas", "favoritar", "favoritos", "guardar"], [
    "Abra a vaga e clique em Salvar vaga. É preciso estar com a conta aberta. Para desfazer, clique em Vaga salva.",
    "As vagas ficam em Vagas Salvas, no menu do Perfil. Lá você abre a vaga, vai ao link de candidatura, quando houver, ou clica em Remover.",
    "Cada conta guarda até 500 vagas salvas.",
  ]),
  article("alertas", "Alertas de vagas", ["alerta", "alertas", "avisar", "aviso", "notificacao"], [
    "No menu do Perfil, abra Alertas e Privacidade. Dê um nome ao alerta e escolha pelo menos um filtro: palavras-chave, cidade ou estado, modalidade, senioridade ou salário mínimo. A frequência pode ser diária ou semanal, e cada conta pode ter até 10 alertas.",
    "Para o alerta ficar ativo, ligue a opção Receber alertas de vagas por e-mail. Sem isso, ele é salvo como pausado. Você pode pausar, ativar ou excluir cada alerta.",
    "Atenção: o envio por e-mail ainda não está ligado. Por enquanto o portal apenas guarda suas preferências.",
  ]),
  article("meus-chamados", "Como acompanhar meus chamados", ["acompanhar", "andamento", "responder", "resposta", "protocolo"], [
    "No menu do Perfil, abra Meus chamados. A lista mostra o código, a categoria e a situação de cada chamado: Em análise, Aguardando sua resposta ou Resolvido.",
    "Clique em um chamado para ver as mensagens e enviar uma resposta. Chamado resolvido não aceita resposta, então abra um novo.",
  ]),
  article("termos-privacidade", "Termos de uso e política de privacidade", ["termos", "politica", "privacidade", "lgpd", "dados", "regras"], [
    "Os Termos de Uso e a Política de Privacidade estão disponíveis em páginas próprias, com link no rodapé do portal.",
  ]),
];
