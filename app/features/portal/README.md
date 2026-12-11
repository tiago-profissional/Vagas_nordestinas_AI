# Portal

O portal é exposto em `/portal/*` por `app/portal/[[...slug]]/page.tsx`, que
carrega os estilos globais e `PortalRouter.tsx`. O roteador mantém as rotas
legadas (por exemplo, `/portal/jobs`, `/portal/profile`, `/portal/dashboard`,
`/portal/admin/users`, `/portal/tickets` e `/portal/termos-de-uso`) sem
interferir nas demais rotas do Next.js. `shared/navigation/router.tsx` adapta
links, parâmetros e navegação legados ao App Router.

## Organização

- `admin/`, `auth/`, `jobs/`, `legal/`, `profile/`, `resume/` e `support/`
  contêm componentes agrupados por domínio; candidaturas ficam em
  `profile/applications/`.
- `shared/` concentra componentes e hooks usados por mais de um domínio.
- `services/http/`, `services/jobs/` e `services/profile/` isolam transporte e
  integrações. Os componentes dependem dessas funções, não diretamente das
  rotas em `app/api`.
- `services/support/ticketsApi.ts` centraliza as operações HTTP de tickets
  (listagem e criação) e mantém o domínio tipado em `support/types/Ticket.ts`.
- `assets/images/` reúne imagens; `types/` contém tipos partilhados e os tipos
  específicos permanecem junto ao domínio; `styles/` separa estilos globais
  dos estilos de cada domínio.

## Integrações

As funções de integração estão em `services/`. A home do portal consulta
primeiro `/portal/api/database-jobs`, que lê `jobs` no MySQL em páginas de 30
registros, conta as páginas a partir dos resultados da consulta e ordena por
`id DESC`. A busca e os filtros são aplicados no banco. Se o banco não estiver
configurado ou a consulta falhar, mantém os fallbacks existentes:
`/portal/api/job-scraper` e `/api/collect-jobs`. A rota do scraper aceita
opcionalmente `GITHUB_SCRAPER_API_TOKEN` como Bearer token, sem expô-lo ao
navegador.

Login, cadastro, sessão, perfil básico e recuperação de senha são atendidos
pelas rotas Next `/api/auth/login`, `/api/auth/register`,
`/api/auth/session`, `/api/auth/profile`, `/api/auth/forgot-password`,
`/api/auth/reset-password` e `/api/auth/logout`. A sessão usa cookie HttpOnly
assinado; respostas e logs não incluem tokens ou senhas. A recuperação grava
apenas o hash do token em `password_resets` e envia o link por SMTP.

O gerenciamento de vagas próprias (listar, criar, editar, pausar, reativar,
arquivar e restaurar) usa as rotas Next `/api/my-jobs`, `/api/my-jobs/[id]` e
`/api/my-jobs/[id]/status`, com sessão e escopo pelo proprietário (o admin também
muda o status). O status é Ativa, Pausada ou Arquivada, e só Ativa aparece para o
público. O botão Excluir arquiva; quem salvou a vaga ou se candidatou continua a
vê-la no histórico, marcada como "Vaga encerrada", e cada mudança fica em
`employer_job_status_events` (migration `2026-12-10-employer-job-status-log.sql`).
Excluir a conta continua apagando as vagas de verdade.

Empresa e membros (migration `2026-12-11-companies.sql`): a tela `/portal/empresa`
usa as rotas `/api/company`, `/api/company/status`, `/api/company/members`,
`/api/company/members/[userId]`, `/api/company/leave`, `/api/company/transfer` e
`/api/company/jobs/attach`. Cada pessoa participa de uma só empresa, com papel de dono
ou recrutador; só quem tem perfil de recrutador ou admin cria uma. O dono adiciona um
recrutador já cadastrado pelo e-mail (sem convite e sem aprovação). Vaga com
`company_id` é gerenciada só pelos membros daquela empresa (o `user_id` dela dá
acesso apenas a vaga avulsa, sem `company_id`); vaga nova de membro entra na empresa
sozinha. Quem sai ou é removido perde o acesso na hora e, na mesma transação, o
responsável pelas vagas passa ao dono. Empresa Inativa tira todas as vagas dela da
busca, do detalhe, do link e das recomendações (condição única `publicRecruiterCondition`
em `app/lib/company-rules.ts`), sem mudar o status de cada vaga. Ao excluir a conta: o
membro sai e as vagas dele ficam com o dono; o dono, havendo outros membros, passa o
posto ao mais antigo; o dono sozinho apaga a empresa e as vagas de verdade. O domínio é
informado pelo dono, não é verificado e não é único.

Candidatura pelo portal (migration `2026-12-12-portal-applications.sql`; **não publicar antes da
tela do recrutador**, veja `docs/publicar.md`): em vaga de recrutador **de empresa** com a opção
"Receber candidaturas pelo portal" ligada (`employer_jobs.accepts_applications`, padrão desligado), o
candidato abre a prévia (`GET /api/portal-apply/recruiter-N`), confere os dados tirados do currículo
confirmado, autoriza e envia (`POST`, 10 por hora). O que a empresa recebe é uma cópia, gravada em
`employer_job_applications`, igual à prévia que o candidato viu: se o currículo ou a vaga mudou no meio,
o servidor responde 409 com a prévia nova e nada é enviado. A tabela de envios não tem `user_id` nem
anotação privada; as anotações, a linha do tempo e o status do candidato ficam em
`portal_job_applications`, que nada do lado do recrutador lê (travado por
`scripts/tests/unit-candidatura-separacao.mjs`). Retirar a candidatura ou excluir o registro apaga a
cópia e a mensagem; excluir a conta, a vaga ou a empresa também. Depois de excluir o registro dá para se
candidatar de novo, com consentimento novo; depois de só retirar, não. Vaga pausada, arquivada ou de
empresa inativa não recebe candidaturas novas, mas as já enviadas ficam com a empresa. O texto do
consentimento tem versão (`APPLY_CONSENT_VERSION`) e o que fica gravado é a versão, a data e o hash do
texto exato exibido. Sem a migration, as rotas respondem 503 e o resto do site segue como antes. Antes de usar em outro ambiente, aplique
`database/migrations/2026-12-01-create-employer-jobs.sql`; a tabela
`employer_jobs` mantém as vagas de recrutadores separadas das tabelas `jobs` e
`github_jobs` usadas pelas listagens. O comparador continua usando o serviço
separado configurado em `NEXT_PUBLIC_AI_API_URL`. Avatares usam URLs absolutas
ou caminhos públicos servidos pelo próprio Next.js. Chamados, candidaturas,
administração de usuários e perfil usam os Route Handlers locais e a sessão do
portal.

Variáveis de ambiente:

- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (MySQL usado pelas
  rotas de vagas, autenticação, perfil, chamados e candidaturas)
- `DB_SSL` e `DB_SSL_CA` (opcionais para MySQL remoto com TLS)
- `AUTH_SESSION_SECRET` (obrigatória para login/cadastro; segredo exclusivo de
  pelo menos 32 bytes, diferente da senha do banco)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` e
  `SMTP_SECURE` (necessárias para envio das instruções de recuperação)
- `NEXT_PUBLIC_APP_URL` (opcional; origem pública do Next usada no link de
  redefinição; padrão: origem da requisição)
- `GITHUB_SCRAPER_API_URL` (opcional; URL completa de um endpoint GET que
  retorna `{ jobs }`, como `https://<host-do-scraper>/api/jobs`)
- `GITHUB_SCRAPER_API_TOKEN` (opcional, apenas no servidor; Bearer token se o
  endpoint do scraper exigir autenticação)
- `NEXT_PUBLIC_AI_API_URL` (URL do serviço separado usado pelo comparador)
- `GITHUB_TOKEN` (opcional e apenas no servidor; aumenta a cota da API GitHub
  usada por `/api/collect-jobs`, usado apenas quando
  `GITHUB_SCRAPER_API_URL` não estiver definida)

O arquivo `.env.example` lista essas variáveis sem credenciais reais.
