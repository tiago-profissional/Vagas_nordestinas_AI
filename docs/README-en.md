# Vagas Nordestinas - Project Documentation

Vagas Nordestinas is a monorepo-style Next.js application that combines job discovery,
resume analysis, and compatibility experiments. It contains a Next.js frontend, a
Python/FastAPI main backend, and a Python/FastAPI AI service.

## Technology stack

- **Frontend:** Next.js 16, React 19, TypeScript, Zustand
- **Next.js API routes:** Gemini resume analysis and GitHub job collection
- **Main backend:** FastAPI, Uvicorn, MySQL, Gemini embeddings
- **AI service:** FastAPI, Uvicorn, NumPy
- **Job source:** open issues from `backend-br/vagas` on GitHub

## Repository structure

```text
next-app/
|-- backend/                 # Main Python/FastAPI backend
|   |-- app/main.py          # Application and /health route
|   |-- app/api/embeddings.py
|   |-- app/db/              # MySQL pool and table setup
|   `-- app/services/        # Embedding and matching services
|-- ai-service/              # Python/FastAPI AI service
|   |-- app/main.py          # Application and /health route
|   `-- app/services/        # Comparison, embeddings, evidence, and scoring modules
|-- nextjs-app/              # Next.js application
|   |-- app/dashboard/       # Resume dashboard and job comparison UI
|   |-- app/jobs/            # GitHub job listing and details
|   |-- app/api/             # Next.js server routes
|   `-- docs/                # Frontend implementation roadmap
|-- docs/                    # Project documentation
`-- README.md
```

## Implemented features

### Resume dashboard

- Upload PDF or DOCX resumes up to 5 MB.
- Extract DOCX text locally with Mammoth.
- Send PDF files or extracted text to Gemini.
- Return name, contact details, location, experience, skills, recommendations, and a 0-100 score.
- Keep processed resume data in the browser Zustand store.

Implementation: `nextjs-app/app/dashboard/` and
`nextjs-app/app/api/upload-cv/route.ts`.

### Job discovery

- Fetch open issues from the `backend-br/vagas` GitHub repository.
- Cache server-side responses for 10 minutes.
- Exclude pull requests.
- Extract title, labels, work mode, seniority, author, date, and description.

Implementation: `nextjs-app/app/lib/githubJobs.ts`,
`nextjs-app/app/api/collect-jobs/route.ts`, and `nextjs-app/app/jobs/`.

### Job comparison

The comparison page currently calls AI-service URLs directly. Those endpoints are being
integrated and are not all registered in the AI service yet:

- `GET /api/jobs`
- `GET /api/areas`
- `GET /api/resume`
- `POST /ai/match/top5`
- `POST /ai/match/{jobId}/explain`

Until these routes are registered, the comparison page can show loading or error states.

### Main backend

- `GET /health`
- `POST /embeddings/jobs`
- `POST /embeddings/candidates`

At startup, the backend initializes MySQL and creates the embedding and match-audit
tables when the required `jobs` and `users` tables exist.

### AI service

At this stage the AI service exposes `GET /health`. Its service modules contain
comparison, embedding, evidence, and scoring foundations, but the public routes for
job matching are not yet registered in `app/main.py`.

## Prerequisites

- Windows PowerShell
- Node.js 20 or newer
- npm
- Python 3.10 or newer
- MySQL or a compatible local database
- Gemini API key for resume and embedding features

## Configuration

There are three environment scopes.

### Frontend

Copy `nextjs-app/.env.example` to `nextjs-app/.env.local`:

```dotenv
NEXT_PUBLIC_API_URL=http://localhost:3001
NEXT_PUBLIC_AI_API_URL=http://localhost:8001
GEMINI_API_KEY=
GITHUB_TOKEN=
```

`GEMINI_API_KEY` is used only by the server-side `/api/upload-cv` route.
`GITHUB_TOKEN` is optional and raises the GitHub API request limit.
Never expose a provider secret as a `NEXT_PUBLIC_*` variable.

### Main backend

Copy `backend/.env.example` to `backend/.env`:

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

The startup lifecycle requires MySQL, and MySQL must contain compatible `jobs` and
`users` tables for the foreign keys created by the backend.

### AI service

Copy `ai-service/.env.example` to `ai-service/.env`:

```dotenv
AI_SERVICE_PORT=8001
OPENAI_API_KEY=
GEMINI_API_KEY=
EMBEDDINGS_MODEL=text-embedding-3-small
```

## Local setup

Run each service in a separate terminal.

### 1. Main backend

```powershell
cd backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m app
```

The backend listens on `http://localhost:3001` by default.

### 2. AI service

```powershell
cd ai-service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
python -m app
```

The AI service listens on `http://localhost:8001` by default.

### 3. Frontend

```powershell
cd nextjs-app
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open `http://localhost:3000`.

## API routes

### Next.js

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/upload-cv` | Analyze a PDF or DOCX resume with Gemini |
| `GET` | `/api/collect-jobs?limit=30&page=1` | Fetch open GitHub issues as jobs |
| `GET` | `/api/users` | Health/test response for the users route |

Resume upload constraints:

- Maximum size: 5 MB
- Accepted formats: PDF and DOCX
- PDF analysis sends the file to Gemini
- DOCX analysis extracts text locally first

### Backend

| Method | Route | Description |
|---|---|---|
| `GET` | `/health` | Service health check |
| `POST` | `/embeddings/jobs` | Create or update a job embedding |
| `POST` | `/embeddings/candidates` | Create or update a candidate embedding |

## Development commands

Run from `nextjs-app/`:

```powershell
npm run dev
npm run lint
npm run build
```

Run AI-service tests, if present:

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
pytest
```

## Security and secrets

- Never commit `.env`, `.env.local`, API keys, database passwords, or tokens.
- `GITHUB_TOKEN` is optional and server-side only.
- `GEMINI_API_KEY` must remain server-side.
- Restrict CORS origins in production.
- Validate and remove AI-generated or uploaded sensitive data according to retention rules.

## Current limitations

- Authentication, registration, and the user database flow are not fully implemented.
- The AI service comparison routes are not registered yet.
- The frontend compare page has direct calls to planned AI-service endpoints.
- Job discovery is sourced from GitHub issues rather than a local job seed.
- Resume data is browser-local and is not automatically synchronized with MySQL.
- The backend and AI service are independent services and must be started separately.

## Additional documentation

- Portuguese: [docs/README-pt-BR.md](README-pt-BR.md)
- Frontend roadmap: [nextjs-app/docs/compare-roadmap.md](../nextjs-app/docs/compare-roadmap.md)
- Legacy notes: [docs/legacy/](legacy/)
