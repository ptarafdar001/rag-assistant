# RAG Research & Enterprise Document Assistant

A full-stack Retrieval-Augmented Generation (RAG) system built with:
- **LangChain** — orchestration, chains, memory
- **FAISS** — local vector store (no cloud needed)
- **HuggingFace sentence-transformers** — `all-MiniLM-L6-v2` embeddings
- **Claude (Anthropic)** — generation via `ConversationalRetrievalChain`
- **FastAPI** — REST backend
- **React + Vite** — frontend UI

---

## Project Structure

```
rag-assistant/
├── backend/
│   ├── main.py              
│   └── requirements.txt
├── frontend/
│   ├── src/App.jsx        
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── sample_paper.txt        
└── README.md
```

---

## ⚙️ Prerequisites

| Tool | Version | Install |
|------|---------|---------|
| Python | ≥ 3.10 | `brew install python` / apt |
| Node.js | ≥ 18 | `brew install node` / nvm |
| pip | latest | `pip install --upgrade pip` |

---

##  Start

### Step 1 — Set up environment
```bash
cd rag-assistant/backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### Step 2 — Set your Groq API key
#### Linux/Mac
export GROQ_API_KEY="replace it with groq API key"

#### Windows CMD
set GROQ_API_KEY="replace it with groq API key"

#### Create a .env file and paste this line  
GROQ_API_KEY="replace it with groq API key"

### Step 3 — Run The Backend
```bash
cd rag-assistant/backend
uvicorn main:app --reload --port 8000

```

### Step 4 — Run the frontend
```bash
cd rag-assistant/frontend
nmp install
npm run dev
```

### Step 5 — Open the UI

```
http://localhost:3000
```

---

##  How to Test

### Test 1 — Using the sample paper (quickest)

```bash
# Upload via curl
curl -X POST http://localhost:8000/upload \
  -F "file=@sample_paper.txt"
```

Then open the UI and try these queries in **Research Mode**:
- *"What is the three-phase algorithm?"*
- *"What are the simulation results compared to baseline?"*
- *"What future work is proposed?"*

---

### Test 2 — Paste text (no file)

In the UI sidebar, click **Paste text / abstract**, paste any text, give it a title, and click **Ingest Text**.

Or via API:
```bash
curl -X POST http://localhost:8000/ingest-text \
  -H "Content-Type: application/json" \
  -d '{
    "title": "My Abstract",
    "text": "This paper proposes a novel approach to..."
  }'
```

---

### Test 3 — Upload any own PDF

```bash
curl -X POST http://localhost:8000/upload \
  
```

---

### Test 4 — Query API directly (bypass UI)

```bash
# Research mode
curl -X POST http://localhost:8000/query \
  -H "Content-Type: application/json" \
  -d '{"question": "Summarise the key contributions", "mode": "research"}'

# Enterprise mode (structured, concise)
curl -X POST http://localhost:8000/query \
  -H "Content-Type: application/json" \
  -d '{"question": "What are the main risks and limitations?", "mode": "enterprise"}'
```

---

### Test 5 — Check health & documents

```bash
curl http://localhost:8000/health
curl http://localhost:8000/documents
curl http://localhost:8000/chat-history
```

---

### Test 6 — Interactive API docs (Swagger UI)

Open: `http://localhost:8000/docs`

All endpoints are explorable there — upload files, fire queries, check state.

---

##  Query Modes

| Mode | Use case |
|------|----------|
| **Research** | Academic papers — asks for citations, limitations, methodology |
| **Enterprise** | Policy/business docs — structured bullets, action items |
| **General** | Casual Q&A without a specific framing |

---

##  Architecture

```
User Question
     │
     ▼
[React Frontend]
     │  POST /query
     ▼
[FastAPI Backend]
     │
     ├─► [FAISS Vector Store]
     │      └─ HuggingFace Embeddings (MiniLM-L6-v2)
     │         Retrieve top-5 relevant chunks
     │
     ├─► [ConversationBufferWindowMemory]
     │      └─ Last 6 exchanges kept
     │
     └─► [ChatAnthropic (claude-sonnet-4)]
            └─ Generate answer with context
     │
     ▼
Answer + Source chunks → Frontend
```

---

##  Customisation

**Change chunk size** (in `main.py`):
```python
splitter = RecursiveCharacterTextSplitter(
    chunk_size=800,   # ← increase for more context per chunk
    chunk_overlap=120 # ← increase for better continuity
)
```

**Change number of retrieved chunks** (in `rebuild_chain`):
```python
retriever=vector_store.as_retriever(search_kwargs={"k": 5})
# k=3 for faster/cheaper, k=8 for more thorough retrieval
```

**Swap embedding model**:
```python
EMBED_MODEL = "sentence-transformers/all-mpnet-base-v2"  # More accurate, slower
```

---
