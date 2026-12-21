# Project Interview Coach (Litmus)

Upload your project (public GitHub repo and report documents). Litmus parses code and documents into grounded chunks, indexes them in Qdrant, and answers questions with streamed, verified, clickable citations.

## Architecture

```
React (Vite)  ->  Express API  ->  MongoDB
                       |
                       +->  Redis (BullMQ)  ->  Ingestion worker
                       |
                       +->  FastAPI RAG service -> Qdrant, FastEmbed, Unstructured, LLM
```

Only the Express API is exposed to the browser. FastAPI, Qdrant, Redis, and MongoDB stay on the private network.

## Folder Structure

```
LITMUS/
├── client/          React (Vite), React Router, TanStack Query, Tailwind CSS
├── server/          Express API, Zod, Mongoose, BullMQ, @babel/parser
├── rag/             FastAPI, Unstructured, FastEmbed, Qdrant, LLM adapter
├── evals/           Phase 2 test set and Ragas evaluation scripts
├── docker-compose.yml
└── .env.example
```

## Phase 1 Quickstart

### 1. Copy environment variables

```bash
cp .env.example .env
```

Set `JWT_SECRET` (at least 32 characters) and `LLM_API_KEY` (for `anthropic` or `openai`). Keep `.env` out of Git.

### 2. Start infrastructure (MongoDB, Redis, Qdrant)

```bash
docker compose up -d
```

### 3. Start the FastAPI RAG service

Python 3.11 or 3.12 is recommended for `unstructured` and `fastembed` prebuilt wheels.

```bash
cd rag
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 4. Start the Express API (and in-process BullMQ worker)

```bash
cd server
npm install
npm run dev
```

To run the worker as a separate process, set `RUN_WORKER_IN_PROCESS=false` and run `npm run worker`.

### 5. Start the React client

```bash
cd client
npm install
npm run dev
```

Open `http://localhost:5173`.

## Phase 1 API Routes

| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account (sets httpOnly JWT cookie) |
| POST | `/api/auth/login` | Sign in (sets httpOnly JWT cookie) |
| POST | `/api/auth/logout` | Clear auth cookie |
| GET | `/api/auth/me` | Current user |
| GET | `/api/projects` | List owned projects |
| POST | `/api/projects` | Create project (validates optional `github.com` URL) |
| GET | `/api/projects/:id` | Get owned project with uploaded documents |
| DELETE | `/api/projects/:id` | Delete project, files, chat history, and Qdrant vectors |
| POST | `/api/projects/:id/documents` | Upload PDF, DOCX, or Markdown document |
| DELETE | `/api/projects/:id/documents/:docId` | Remove an uploaded document |
| POST | `/api/projects/:id/ingest` | Enqueue BullMQ ingestion job |
| GET | `/api/projects/:id/status` | Poll ingestion status, progress, and errors |
| GET | `/api/projects/:id/chat` | Load saved chat messages and citations |
| POST | `/api/projects/:id/chat` | Stream grounded answer over SSE with verified citations |

## Security & Grounding Rules

- Strict ownership scoping (`userId` + `projectId`) on every MongoDB query and Qdrant vector filter.
- GitHub imports accept only `https://github.com/<owner>/<repo>` URLs, check repo size, disable git hooks and symlinks, cap file count/size, and never execute imported code.
- Skips `node_modules`, build folders, binaries, lock files, and `.env` files.
- Scans text for common secrets (API keys, private keys, JWTs, connection strings) and redacts them before chunking or embedding.
- Prompt treats source text strictly as untrusted data and requires `[S#]` citation tags.
- Code checks every cited ID against the retrieved source list and strips/flags any invalid IDs.

## Phase 2 Evaluation Results (Measured on `TRIPIT`, 426 chunks)

Dataset: 36 grounded questions (`12` identifier, `12` semantic, `12` architecture) generated from 40 unique files in the indexed **TRIPIT** repo ([evals/dataset.json](evals/dataset.json)). Full metrics in [evals/results.md](evals/results.md). Ragas-style metrics (faithfulness, answer relevancy, context precision, context recall) were judged on 12 evenly spaced questions per setup using `gemini-3.5-flash-lite`.

| Setup | Hit rate@5 | Faithfulness | Latency (Retrieval / E2E) |
|---|---|---|---|
| Dense only (`BAAI/bge-small-en-v1.5`) | 94.4% | 0.99 | 24 ms / 2415 ms |
| Dense + BM25 (`Qdrant/bm25` + RRF) | 97.2% | 0.96 | 46 ms / 2961 ms |
| Dense + BM25 + rerank (`Xenova/ms-marco-MiniLM-L-6-v2`) | 94.4% | 1.00 | 1554 ms / 4900 ms |

Additional metrics from [evals/results.json](evals/results.json):
- **Context Precision**: `0.86` (dense) → `0.77` (hybrid) → `0.88` (hybrid + rerank)
- **Context Recall**: `0.96` (dense) → `0.97` (hybrid) → `1.00` (hybrid + rerank)
- **Answer Relevancy**: `1.00` across all 3 setups
- **Est. LLM cost / question**: ~$0.00035 (`gemini-3.5-flash-lite` list rate; free tier bill is $0)

### What the numbers show
- **Dense + BM25 (RRF)** achieved the highest **Hit rate@5 (97.2%)** — boosting semantic queries from `83.3%` to `91.7%` — at only `+22 ms` retrieval latency. Rank fusion alone can occasionally pull noisy lexical matches higher, explaining the dip in Context Precision (`0.86` → `0.77`).
- **Dense + BM25 + Rerank** achieved the best **Faithfulness (1.00)**, **Context Recall (1.00)**, and **Context Precision (0.88)** by re-scoring the top 30 RRF candidates with a cross-encoder. On local CPU, reranking adds `~1.5 s` per query; switch `RETRIEVAL_MODE=hybrid` for lowest latency or configure `RERANK_PROVIDER=cohere`/`voyage` for faster cloud reranking.

Switch retrieval modes anytime via `.env`:
```env
RETRIEVAL_MODE=dense          # dense | hybrid | hybrid_rerank
```

## Deploying to Render + Vercel

1. **Push this repo to GitHub** (`.env`, `qdrant_data/`, `uploads/`, and `repo-cache/` are gitignored).
2. **Deploy both backend services on Render** using [render.yaml](render.yaml):
   - In Render → **New → Blueprint** → select your GitHub repo.
   - Render creates **`litmus-rag`** (Python FastAPI, uses lightweight `rag/requirements-render.txt`) and **`litmus-api`** (Node Express + BullMQ worker).
   - Set these env vars on **`litmus-rag`**:
     - `LLM_API_KEY`: your Gemini API key
     - `RAG_INTERNAL_TOKEN`: a strong random string (same value on both services!)
     - *(Leave `QDRANT_PATH=./qdrant_data` for local disk mode, or set `QDRANT_URL` + `QDRANT_API_KEY` and clear `QDRANT_PATH` if you use hosted Qdrant later.)*
   - Set these env vars on **`litmus-api`**:
     - `MONGO_URI`: your MongoDB Atlas connection string
     - `REDIS_URL`: your Upstash `rediss://...` URL
     - `RAG_SERVICE_URL`: the public/internal URL of `litmus-rag` (no trailing slash)
     - `RAG_INTERNAL_TOKEN`: same token as `litmus-rag`
     - `CLIENT_ORIGIN`: your Vercel frontend URL (e.g., `https://your-app.vercel.app`)
   - Update `client/vercel.json` destination URL if your Render API URL differs from `https://litmus-api.onrender.com`.
3. **Deploy the frontend on Vercel**:
   - Import the repo in Vercel and set **Root Directory** to `client`.
   - Framework Preset: **Vite** (`npm run build`, output `dist`).
   - Because [client/vercel.json](client/vercel.json) proxies `/api/*` straight to Render, httpOnly cookies stay **same-site** and work cleanly in all browsers (Safari, Chrome, mobile).

> **Note on Render Free Tier:** Free services sleep after inactivity (first request wakes in ~30–60s), have 512 MB RAM (so `render.yaml` defaults `RETRIEVAL_MODE=hybrid`, which scored 97.2% Hit@5 in ~46 ms without loading a cross-encoder), and use ephemeral disk (re-index projects after a redeploy unless using a persistent disk or hosted Qdrant).

## Tests

```bash
# Express unit & API tests
cd server
npm test

# Python citation/prompt tests
cd rag
pytest
```
