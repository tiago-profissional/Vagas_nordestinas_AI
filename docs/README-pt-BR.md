# Vagas Nordestinas - Documentacao do Projeto

O Vagas Nordestinas e uma aplicacao organizada em tres partes principais: frontend Next.js,
backend principal em Python/FastAPI e servico de IA em Python/FastAPI.

## Tecnologias

- **Frontend:** Next.js 16, React 19, TypeScript, Zustand
- **Rotas server-side do Next.js:** analise de curriculo com Gemini e coleta de vagas no GitHub
- **Backend principal:** FastAPI, Uvicorn, MySQL, embeddings Gemini
- **Servico de IA:** FastAPI, Uvicorn, NumPy
- **Origem das vagas:** issues abertas do repositorio `backend-br/vagas` no GitHub

## Estrutura

```text
next-app/
|-- backend/                 # Backend principal Python/FastAPI
|   |-- app/main.py          # Aplicacao e rota /health
|   |-- app/api/embeddings.py
|   |-- app/db/              # Pool MySQL e criacao das tabelas
|   `-- app/services/        # Embeddings e matching
|-- ai-service/              # Servico Python/FastAPI de IA
|   |-- app/main.py          # Aplicacao e rota /health
|   `-- app/services/        # Comparacao, embeddings, evidencias e score
|-- nextjs-app/              # Aplicacao Next.js
|   |-- app/dashboard/       # Dashboard e comparacao de vagas
|   |-- app/jobs/            # Listagem e detalhe das vagas
|   |-- app/api/             # Rotas server-side do Next.js
|   `-- docs/                # Roteiro de implementacao das telas
|-- docs/                    # Documentacao do projeto
`-- README.md
```

## Funcionalidades implementadas

### Dashboard de curriculo

- Upload de curriculo em PDF ou DOCX, ate 5 MB.
- Extracao local do texto DOCX com Mammoth.
- Envio do PDF ou texto extraido para o Gemini.
- Retorno de nome, contato, localizacao, experiencia, habilidades, recomendacoes e score de 0 a 100.
- Armazenamento dos dados processados no Zustand do navegador.

Implementacao: `nextjs-app/app/dashboard/` e
`nextjs-app/app/api/upload-cv/route.ts`.

### Descoberta de vagas

- Busca issues abertas no repositorio `backend-br/vagas`.
- Mantem cache server-side por 10 minutos.
- Ignora pull requests.
- Extrai titulo, labels, modelo de trabalho, senioridade, autor, data e descricao.

Implementacao: `nextjs-app/app/lib/githubJobs.ts`,
`nextjs-app/app/api/collect-jobs/route.ts` e `nextjs-app/app/jobs/`.

### Comparacao de vaga e curriculo

A pagina de comparacao faz chamadas diretamente ao servico de IA. Os endpoints abaixo
sao planejados e ainda nao estao todos registrados no AI Service:

- `GET /api/jobs`
- `GET /api/areas`
- `GET /api/resume`
- `POST /ai/match/top5`
- `POST /ai/match/{jobId}/explain`

Enquanto as rotas nao forem registradas, a pagina pode apresentar estados de carregamento ou erro.

### Backend principal

- `GET /health`
- `POST /embeddings/jobs`
- `POST /embeddings/candidates`

Na inicializacao, o backend cria o pool de MySQL e prepara as tabelas de embeddings e auditoria
quando as tabelas `jobs` e `users` necessarias ja existirem.

### Servico de IA

Na situacao atual, o servico expõe `GET /health`. Os modulos de comparacao, embeddings,
evidencias e score existem como base, mas as rotas publicas de matching ainda nao foram
registradas em `app/main.py`.

## Requisitos

- Windows PowerShell
- Node.js 20 ou superior
- npm
- Python 3.10 ou superior
- MySQL ou banco compativel
- chave da API Gemini para analise e embeddings

## Configuracao

O projeto usa tres configuracoes de ambiente.

### Frontend

Copie `nextjs-app/.env.example` para `nextjs-app/.env.local`:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_AI_API_URL=http://localhost:8001
GEMINI_API_KEY=
GITHUB_TOKEN=
```

`GEMINI_API_KEY` e usada apenas pela rota server-side `/api/upload-cv`.
`GITHUB_TOKEN` e opcional e aumenta o limite de requisicoes do GitHub.
Nunca coloque um segredo em uma variavel iniciada por `NEXT_PUBLIC_`.

### Backend principal

Copie `backend/.env.example` para `backend/.env`:

```dotenv
PORT=3001
FRONTEND_URL=http://localhost:3000
AI_SERVICE_URL=http://localhost:8001

DB_HOST=127.0.0.1
DB_PORT=3306
DB_NAME=vagas_nordestinas
DB_USER=root
DB_PASSWORD=
RESUME_TABLE=usuarios
DEMO_USER_ID=1
GEMINI_API_KEY=
```

O backend precisa de MySQL na inicializacao. As tabelas `jobs` e `users` devem existir
porque elas sao usadas pelas chaves estrangeiras criadas pelo backend.

### Servico de IA

Copie `ai-service/.env.example` para `ai-service/.env`:

```dotenv
AI_SERVICE_PORT=8001
OPENAI_API_KEY=
GEMINI_API_KEY=
EMBEDDINGS_MODEL=text-embedding-3-small
```

## Execucao local

Execute cada servico em um terminal separado.

### 1. Backend principal

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m app
```

Por padrao, o backend fica em `http://localhost:3001`.

### 2. Servico de IA

```powershell
cd ai-service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m app
```

Por padrao, o servico fica em `http://localhost:8001`.

### 3. Frontend

```powershell
cd nextjs-app
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Acesse `http://localhost:3000`.

## Rotas da aplicacao

### Next.js

| Metodo | Rota | Descricao |
|---|---|---|
| `POST` | `/api/upload-cv` | Analisa um curriculo PDF ou DOCX com Gemini |
| `GET` | `/api/collect-jobs?limit=30&page=1` | Busca issues abertas no GitHub e devolve como vagas |
| `GET` | `/api/users` | Resposta de teste/saude da rota de usuarios |

Regras do upload:

- Tamanho maximo: 5 MB
- Formatos aceitos: PDF e DOCX
- PDF: enviado ao Gemini
- DOCX: texto extraido localmente antes da analise

### Backend

| Metodo | Rota | Descricao |
|---|---|---|
| `GET` | `/health` | Verificacao de disponibilidade |
| `POST` | `/embeddings/jobs` | Cria ou atualiza embedding de vaga |
| `POST` | `/embeddings/candidates` | Cria ou atualiza embedding de candidato |

## Comandos de desenvolvimento

Na pasta `nextjs-app/`:

```powershell
npm run dev
npm run lint
npm run build
```

Para executar testes do servico de IA, se existirem:

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
pytest
```

## Seguranca e credenciais

- Nunca versione `.env`, `.env.local`, chaves de API, senhas ou tokens.
- `GITHUB_TOKEN` e opcional e deve permanecer no servidor.
- `GEMINI_API_KEY` deve permanecer no servidor.
- Restrinja o CORS em producao.
- Valide e remova dados sensiveis enviados pelo usuario conforme as regras de retencao.

## Limitacoes atuais

- Autenticacao, cadastro e fluxo completo de usuarios ainda nao estao implementados.
- Rotas de comparacao no AI Service ainda nao estao registradas.
- A pagina de comparacao faz chamadas diretamente a endpoints planejados.
- A descoberta de vagas usa issues do GitHub em vez de uma base local completa.
- Dados do curriculo ficam no navegador e nao sincronizam automaticamente com o MySQL.
- Backend e AI Service precisam ser iniciados separadamente.

## Documentacao adicional

- Ingles: [docs/README-en.md](README-en.md)
- Roteiro do frontend: [nextjs-app/docs/compare-roadmap.md](../nextjs-app/docs/compare-roadmap.md)
- Notas antigas: [docs/legacy/](legacy/)
