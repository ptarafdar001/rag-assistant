
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from typing import Optional
import os, tempfile, shutil, json

# ── LangChain imports ──────────────────────────────────────────────────────────
from langchain_community.document_loaders import PyPDFLoader, TextLoader
from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import FAISS
from langchain_groq import ChatGroq
from langchain_huggingface import HuggingFaceEmbeddings
from langchain.chains import ConversationalRetrievalChain
from langchain.memory import ConversationBufferWindowMemory
from langchain.schema import Document

from dotenv import load_dotenv
load_dotenv()

# ── App setup ──────────────────────────────────────────────────────────────────
app = FastAPI(title="RAG Research Assistant", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Global state (in-memory for demo; swap Redis/DB for production) ────────────
vector_store: Optional[FAISS] = None
qa_chain = None
document_registry: list[dict] = []  # {name, chunks, size}
chat_history: list[dict] = []

# ── Models ─────────────────────────────────────────────────────────────────────
EMBED_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
embeddings = HuggingFaceEmbeddings(model_name=EMBED_MODEL)

def get_llm():
    api_key = os.environ.get("GROQ_API_KEY")
    if not api_key:
        raise HTTPException(status_code=500, detail="GROQ_API_KEY not set")
    return ChatGroq(
        model="llama-3.3-70b-versatile",
        groq_api_key=api_key,
        max_tokens=1500,
        temperature=0.2,
    )

def rebuild_chain():
    global qa_chain, vector_store
    if vector_store is None:
        qa_chain = None
        return
    memory = ConversationBufferWindowMemory(
        memory_key="chat_history",
        return_messages=True,
        output_key="answer",
        k=6,
    )
    qa_chain = ConversationalRetrievalChain.from_llm(
        llm=get_llm(),
        retriever=vector_store.as_retriever(search_kwargs={"k": 5}),
        memory=memory,
        return_source_documents=True,
        output_key="answer",
    )

# ── Pydantic schemas ───────────────────────────────────────────────────────────
class QueryRequest(BaseModel):
    question: str
    mode: str = "research"   # "research" | "enterprise" | "general"

class QueryResponse(BaseModel):
    answer: str
    sources: list[dict]
    tokens_used: int

# ── Routes ─────────────────────────────────────────────────────────────────────

@app.get("/")
def root():
    return {"status": "RAG Assistant running", "docs": "/docs"}


@app.get("/health")
def health():
    return {
        "status": "ok",
        "documents_loaded": len(document_registry),
        "vector_store_ready": vector_store is not None,
    }


@app.post("/upload")
async def upload_document(file: UploadFile = File(...)):
    """Ingest a PDF or TXT document into the vector store."""
    global vector_store

    allowed = {".pdf", ".txt", ".md"}
    ext = os.path.splitext(file.filename)[-1].lower()
    if ext not in allowed:
        raise HTTPException(status_code=400, detail=f"File type {ext} not supported. Use PDF/TXT/MD.")

    # Save to temp
    with tempfile.NamedTemporaryFile(delete=False, suffix=ext) as tmp:
        shutil.copyfileobj(file.file, tmp)
        tmp_path = tmp.name

    try:
        # Load
        if ext == ".pdf":
            loader = PyPDFLoader(tmp_path)
        else:
            loader = TextLoader(tmp_path, encoding="utf-8")

        raw_docs = loader.load()

        # Chunk
        splitter = RecursiveCharacterTextSplitter(
            chunk_size=800,
            chunk_overlap=120,
            separators=["\n\n", "\n", ". ", " "],
        )
        chunks = splitter.split_documents(raw_docs)

        # Tag each chunk with source filename
        for c in chunks:
            c.metadata["source_file"] = file.filename

        # Add to FAISS
        if vector_store is None:
            vector_store = FAISS.from_documents(chunks, embeddings)
        else:
            vector_store.add_documents(chunks)

        document_registry.append({
            "name": file.filename,
            "chunks": len(chunks),
            "pages": len(raw_docs),
        })

        rebuild_chain()

        return {
            "message": f"Ingested '{file.filename}' → {len(chunks)} chunks",
            "total_documents": len(document_registry),
        }

    finally:
        os.unlink(tmp_path)


@app.post("/ingest-text")
async def ingest_text(payload: dict):
    """Ingest raw text (e.g. pasted abstract or notes)."""
    global vector_store
    text = payload.get("text", "").strip()
    title = payload.get("title", "Pasted Text")
    if not text:
        raise HTTPException(status_code=400, detail="No text provided")

    splitter = RecursiveCharacterTextSplitter(chunk_size=800, chunk_overlap=120)
    docs = splitter.create_documents([text], metadatas=[{"source_file": title}])

    if vector_store is None:
        vector_store = FAISS.from_documents(docs, embeddings)
    else:
        vector_store.add_documents(docs)

    document_registry.append({"name": title, "chunks": len(docs), "pages": 1})
    rebuild_chain()

    return {"message": f"Ingested '{title}' → {len(docs)} chunks"}


@app.post("/query", response_model=QueryResponse)
async def query(req: QueryRequest):
    """Ask a question against the loaded documents."""
    global chat_history

    if qa_chain is None:
        raise HTTPException(status_code=400, detail="No documents loaded. Upload a document first.")

    # Mode-aware system prefix injected into the question
    prefixes = {
        "research": "You are an expert research assistant. Answer with academic rigour, cite sections, and note limitations. Question: ",
        "enterprise": "You are a senior enterprise analyst. Be concise, structured, and actionable. Question: ",
        "general": "Answer clearly and helpfully. Question: ",
    }
    augmented_q = prefixes.get(req.mode, "") + req.question

    result = qa_chain({"question": augmented_q})
    answer = result["answer"]
    source_docs = result.get("source_documents", [])

    # De-duplicate sources
    seen = set()
    sources = []
    for doc in source_docs:
        key = (doc.metadata.get("source_file", "Unknown"), doc.metadata.get("page", ""))
        if key not in seen:
            seen.add(key)
            sources.append({
                "file": doc.metadata.get("source_file", "Unknown"),
                "page": doc.metadata.get("page", "N/A"),
                "snippet": doc.page_content[:200] + "…",
            })

    chat_history.append({"role": "user", "content": req.question})
    chat_history.append({"role": "assistant", "content": answer})

    return QueryResponse(answer=answer, sources=sources, tokens_used=len(answer.split()) * 2)


@app.get("/documents")
def list_documents():
    return {"documents": document_registry}


@app.delete("/documents")
def clear_all():
    global vector_store, qa_chain, document_registry, chat_history
    vector_store = None
    qa_chain = None
    document_registry = []
    chat_history = []
    return {"message": "All documents cleared"}


@app.get("/chat-history")
def get_history():
    return {"history": chat_history[-20:]}