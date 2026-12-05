# Login com Google e GitHub: como ligar

O código está pronto e **desligado**. Os botões só aparecem quando as variáveis abaixo existem no servidor.

Antes de tudo: rode `database/migrations/2026-12-05-fase1-complemento-58.sql` no banco (depois do backup).

Variáveis (no `.env.local` ou no painel da hospedagem; nunca no repositório):

- `APP_URL`: endereço do site, por exemplo `https://vagasnordestinas.com`
- `AUTH_SESSION_SECRET`: a mesma já usada no login
- `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET`
- `GITHUB_CLIENT_ID` e `GITHUB_CLIENT_SECRET`

## Google

1. Acesse https://console.cloud.google.com e crie um projeto.
2. Em "Google Auth Platform", preencha a tela de consentimento (tipo Externo) com os escopos `openid`, `email` e `profile`.
3. Em "Clientes", crie um cliente OAuth do tipo "Aplicativo da Web".
4. Em "URIs de redirecionamento autorizados", coloque `<APP_URL>/api/oauth/google/callback`.
5. Copie o ID e o segredo para as variáveis. Para uso público, publique o app na tela de consentimento.

## GitHub

1. Acesse https://github.com/settings/developers e clique em "New OAuth App".
2. Homepage URL: `<APP_URL>`.
3. Authorization callback URL: `<APP_URL>/api/oauth/github/callback`.
4. Copie o Client ID, gere um Client secret e coloque nas variáveis.

O GitHub aceita só um endereço de retorno por app: crie um app para o teste local (`http://localhost:3000`) e outro para o site.

## Como as contas são tratadas

- E-mail novo, confirmado pelo provedor: cria a conta.
- Já existe conta com o mesmo e-mail: **não** entra automaticamente. A pessoa entra com a senha e conecta o provedor no perfil. Isso impede tomada de conta, já que o cadastro com senha ainda não confirma e-mail (card #45).
- E-mail não confirmado pelo provedor: recusado.
- Conta criada pelo login social pode definir uma senha em "Esqueci a senha".
