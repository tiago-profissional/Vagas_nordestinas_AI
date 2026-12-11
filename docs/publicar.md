# Como publicar

Faça **nesta ordem**: backup, banco, variáveis, push, conferência.
O banco vem antes do código: sem as migrations, "Minhas candidaturas" e as telas novas dão erro.

## 1. Backup do banco (Hostinger, pelo painel)

1. Entre no hPanel e abra **Bancos de dados → phpMyAdmin**.
2. Clique em **Entrar no phpMyAdmin** no banco que o site usa (o mesmo de `DB_NAME`).
3. Clique no nome do banco na coluna da esquerda e abra a aba **Exportar**.
4. Método **Rápido**, formato **SQL**, botão **Exportar** (ou **Executar**).
5. Abra o arquivo baixado e confira que ele tem `CREATE TABLE` da tabela `users` e que não termina cortado.
6. Guarde o arquivo **fora da pasta do projeto**: ele tem dados pessoais e o repositório é público.

Para voltar atrás: aba **Importar** com esse arquivo. Importar em um banco que já tem as tabelas
dá erro de "tabela já existe"; nesse caso peça ajuda antes de apagar qualquer coisa.

## 2. Ver o que o banco já tem (só leitura)

Cole na aba **SQL**:

```sql
SELECT TABLE_NAME AS ja_existe FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE()
  AND (TABLE_NAME LIKE 'portal\_%' OR TABLE_NAME = 'employer_jobs')
ORDER BY TABLE_NAME;

SELECT TABLE_NAME, COLUMN_NAME AS ja_existe FROM information_schema.COLUMNS
WHERE TABLE_SCHEMA = DATABASE()
  AND ((TABLE_NAME = 'users' AND COLUMN_NAME IN
        ('languages', 'seniority', 'salary_expectation', 'salary_expectation_max', 'salary_currency'))
    OR (TABLE_NAME = 'portal_job_applications' AND COLUMN_NAME = 'personal_note'));
```

Com tudo aplicado, saem **12 tabelas** e **6 colunas**.

## 3. Aplicar as migrations

Os arquivos estão em `database/migrations/`. Cole o conteúdo inteiro de cada um na aba **SQL**,
um de cada vez, nesta ordem:

| # | Arquivo | Cria |
|---|---------|------|
| 1 | `2026-12-01-create-employer-jobs.sql` | vagas de empregador |
| 2 | `2026-12-01-create-portal-job-applications.sql` | candidaturas |
| 3 | `2026-12-05-create-portal-saved-jobs.sql` | vagas salvas (#52) |
| 4 | `2026-12-05-fase1-lote-55-54-56-57-77.sql` | histórico, denúncias, linha do tempo, consentimentos, alertas, 3 colunas em `users` |
| 5 | `2026-12-05-fase1-complemento-56.sql` | nota pessoal na candidatura |
| 6 | `2026-12-05-fase1-complemento-77.sql` | faixa salarial e moeda |
| 7 | `2026-12-05-fase1-complemento-58.sql` | login social (#58) |
| 8 | `2026-12-05-fase2-lote-71.sql` | conversa dos chamados |
| 9 | `2026-12-05-fase2-lote-78-59-79-80-81.sql` | currículos salvos e registro de exclusão |
| 10 | `2026-12-10-employer-job-status-log.sql` | registro das mudanças de status (pausar e arquivar) das vagas de recrutador |
| 11 | `2026-12-11-companies.sql` | empresas, membros e histórico da empresa, mais a coluna `company_id` nas vagas de recrutador (as vagas que já existem continuam avulsas) |

| 12 | `2026-12-12-portal-applications.sql` | candidatura pelo portal: tabela `employer_job_applications` e a coluna `employer_jobs.accepts_applications` (**NÃO aplicar ainda: veja o aviso abaixo**) |

> **Não publique a candidatura pelo portal antes da tela do recrutador.** Esse recurso guarda
> o que o candidato envia, mas a tela para a empresa ver os candidatos é o item seguinte. Sem
> ela, o candidato envia a candidatura e ninguém vê. Na prática:
> - **Não aplique a migration 12 em produção** até a tela do recrutador estar pronta e publicada
>   junto. A caixa "Receber candidaturas pelo portal" nas telas de vaga aparece assim que a
>   migration existe.
> - Sem a migration 12, o site funciona como antes: o botão da vaga é o de sempre e as rotas
>   `/api/portal-apply/*` respondem 503 (testado).
> - Se a migration 12 for aplicada por engano, desligue a opção nas vagas que a ligaram (ou rode
>   o desfazer do cabeçalho do arquivo, que apaga as candidaturas já enviadas).
>
> **Decisão pendente: prazo de retenção.** Hoje a cópia enviada fica guardada enquanto a vaga
> existir; só some quando o candidato retira a candidatura ou exclui o registro ou a conta, ou
> quando a vaga ou a empresa são excluídas. Não há limpeza automática de vagas arquivadas. O
> texto do consentimento e a política dizem isso com clareza. Falta decidir se haverá um prazo
> (por exemplo, apagar 12 meses depois de arquivar a vaga) e, se houver, mudar o texto e subir a
> versão do consentimento (`APPLY_CONSENT_VERSION` em `app/lib/portal-apply-rules.ts`).
>
> Também revise, antes de publicar, o texto do consentimento (mesmo arquivo) e a seção 23 da
> política de privacidade.

Faça backup do banco antes do 10, do 11 e do 12. Sem o 11, o site funciona como antes e as rotas
`/api/company*` respondem 503. Para desfazer o 11, veja o cabeçalho do próprio arquivo.

Todos podem rodar duas vezes: testado em MariaDB 10.4 local, com o banco idêntico depois da segunda vez.
Por isso, na dúvida sobre o que já foi aplicado, rode todos. Os de número 1, 2 e 3 provavelmente
já estão no seu banco.

Se algum der erro, pare nele e não publique. No fim, repita a consulta do passo 2.

## 4. Variáveis de ambiente (só nomes)

Cadastre no painel de **cada** lugar que publica o site (veja o passo 5).

**Obrigatórias**

- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (e `DB_SSL`, `DB_SSL_CA` se o banco exigir)
- `AUTH_SESSION_SECRET` (32 caracteres ou mais; trocar derruba os logins)
- `APP_URL` (**nova**: endereço público do site; sem ela e sem `NEXT_PUBLIC_APP_URL` a recuperação de senha falha)
- `TRUST_PROXY` (**nova**: `true` em hospedagem com proxy na frente; sem ela todos os visitantes dividem o mesmo limite de tentativas)

**Para cada recurso funcionar**

- `AI_SERVICE_URL`, `AI_SERVICE_TOKEN` (**novas**): endereço do serviço de IA em Python e o token interno
  (igual ao `INTERNAL_TOKEN` do serviço). Sem elas o site funciona no plano B (regras e modelos prontos).
  A `GEMINI_API_KEY` **sai daqui** e vai para o `.env` do serviço de IA (veja o passo 5).
- `RESUME_STORAGE_DIR` (**nova**): pasta onde os currículos ficam
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`: e-mail

**Opcionais**

- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`: login social (**novas**; ver `login-social.md`)
- `CV_UPLOADS_PER_USER_PER_DAY`, `CV_UPLOADS_PER_DAY`: cotas (**novas**)
- `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_PORTAL_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_AI_API_URL`
- `GITHUB_TOKEN`, `GITHUB_SCRAPER_API_URL`, `GITHUB_SCRAPER_API_TOKEN`: coleta de vagas

Não cadastre `TURNSTILE_SECRET_KEY`: as telas ainda não enviam o captcha e o cadastro passaria a falhar.

## 5. Onde o site publica

- **Vercel**: ligada ao GitHub. Cada push na `main` publica sozinho em `vagas-nordestinas.vercel.app`
  (outras branches geram prévia).
- **Hostinger**: o domínio `vagasnordestinas.com` aponta para ela. Pelo repositório **não dá para saber**
  se ela atualiza sozinha no push. Veja no hPanel, na página do site, se há implantação automática pelo Git.

### Currículos (`RESUME_STORAGE_DIR`)

- **Na Vercel não funciona**: o disco é somente leitura (só `/tmp`, que é apagado). O envio de currículo
  falha lá. Para funcionar seria preciso guardar os arquivos em um armazenamento externo.
- **Na Hostinger** funciona se a variável apontar para uma pasta com caminho completo, **fora** da pasta
  do projeto e fora de `public_html`. Depois de publicar, envie um currículo de teste, publique de novo
  e confira que o arquivo ainda baixa.

### Serviço de IA em Python (`ai-service`, branch `feat/ia-python`)

- **Ainda não tem lugar definido para rodar.** Precisa de um servidor com Python 3.13 (Render, Railway, Fly.io
  ou uma VPS). A Vercel e a hospedagem compartilhada da Hostinger não servem para ele.
- No `.env` do serviço: `ENVIRONMENT=production`, `INTERNAL_TOKEN` (32+ caracteres, o mesmo do
  `AI_SERVICE_TOKEN` do site), `GEMINI_API_KEY` e, se quiser, `GEMINI_MODEL`. Não cadastre `GEMINI_BASE_URL`
  (é só para teste).
- Use HTTPS no `AI_SERVICE_URL`. Confira `GET /health` antes de ligar as variáveis no site.
- Enquanto o serviço não estiver no ar, deixe `AI_SERVICE_URL` vazia: o site funciona no plano B.

## 6. Publicar e conferir

1. `git push origin main`
2. Espere o fim da publicação na Vercel e na Hostinger.
3. No site: entrar, buscar uma vaga, salvar, abrir "Minhas candidaturas", enviar um currículo,
   abrir "Otimizar currículo" e pedir a recuperação de senha.

Se algo quebrar: na Vercel, **Deployments → versão anterior → Rollback**; na Hostinger, publique de novo
o commit `7855764` (a versão que está hoje no GitHub). As migrations só acrescentam tabelas e colunas,
então a versão antiga continua funcionando com elas.
