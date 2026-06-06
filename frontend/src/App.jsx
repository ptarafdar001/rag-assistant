import { useState, useRef, useEffect } from "react";

// const API = "http://localhost:8000";
const API = "/api";

const MODES = [
  { id: "research", label: "Research", icon: "🧠", desc: "Academic rigour, citations" },
  { id: "enterprise", label: "Enterprise", icon: "🏢", desc: "Structured, actionable" },
  { id: "general", label: "General", icon: "💬", desc: "Clear and direct" },
];

function SourceBadge({ source }) {
  return (
    <div style={{
      background: "rgba(117, 118, 133, 0.08)",
      border: "1px solid rgba(55, 55, 234, 0.2)",
      borderRadius: 8,
      padding: "6px 10px",
      fontSize: 11,
      color: "#a5b4fc",
      marginTop: 6,
    }}>
      <span style={{ color: "#36363d", fontWeight: 700 }}>📄 {source.file}</span>
      {source.page !== "N/A" && <span style={{ marginLeft: 8, opacity: 0.7 }}>p.{source.page}</span>}
      <div style={{ marginTop: 4, opacity: 0.65, fontStyle: "italic", lineHeight: 1.4 }}>{source.snippet}</div>
    </div>
  );
}

function Message({ msg }) {
  const isUser = msg.role === "user";
  return (
    <div style={{
      display: "flex",
      flexDirection: isUser ? "row-reverse" : "row",
      gap: 12,
      marginBottom: 20,
      alignItems: "flex-start",
    }}>
      <div style={{
        width: 34, height: 34, borderRadius: "50%",
        background: isUser
          ? "linear-gradient(135deg,#6366f1,#8b5cf6)"
          : "linear-gradient(135deg,#0f172a,#1e293b)",
        border: isUser ? "none" : "1px solid #334155",
        display: "flex", alignItems: "center", justifyContent: "center",
        fontSize: 14, flexShrink: 0,
      }}>
        {isUser ? "👤" : "🤖"}
      </div>
      <div style={{ maxWidth: "78%", minWidth: 60 }}>
        <div style={{
          background: isUser
            ? "linear-gradient(135deg,#4f46e5,#7c3aed)"
            : "rgba(15,23,42,0.8)",
          border: isUser ? "none" : "1px solid #1e293b",
          borderRadius: isUser ? "16px 4px 16px 16px" : "4px 16px 16px 16px",
          padding: "12px 16px",
          color: isUser ? "#fff" : "#e2e8f0",
          fontSize: 14,
          lineHeight: 1.65,
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
        }}>
          {msg.content}
        </div>
        {msg.sources?.length > 0 && (
          <div style={{ marginTop: 6 }}>
            <div style={{ fontSize: 11, color: "#64748b", marginBottom: 4, marginLeft: 2 }}>
              Sources ({msg.sources.length})
            </div>
            {msg.sources.map((s, i) => <SourceBadge key={i} source={s} />)}
          </div>
        )}
      </div>
    </div>
  );
}

export default function App() {
  const [docs, setDocs] = useState([]);
  const [messages, setMessages] = useState([
    { role: "assistant", content: "Hello! Upload your research papers or documents, then ask me anything about them. I support PDF, TXT, and Markdown files — or paste text directly.\n\nTry: *\"Summarise the key contributions of the uploaded paper\"* or *\"What methodology was used?\"*" }
  ]);
  const [input, setInput] = useState("");
  const [mode, setMode] = useState("research");
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteTitle, setPasteTitle] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [status, setStatus] = useState(null);
  const fileRef = useRef();
  const bottomRef = useRef();
  const inputRef = useRef();

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const fetchDocs = async () => {
    try {
      const r = await fetch(`${API}/documents`);
      const d = await r.json();
      setDocs(d.documents || []);
    } catch (_) {}
  };

  const uploadFile = async (file) => {
    setUploading(true);
    setStatus({ type: "info", text: `Uploading ${file.name}…` });
    const fd = new FormData();
    fd.append("file", file);
    try {
      const r = await fetch(`${API}/upload`, { method: "POST", body: fd });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail);
      setStatus({ type: "success", text: d.message });
      fetchDocs();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setUploading(false);
      setTimeout(() => setStatus(null), 4000);
    }
  };

  const ingestPaste = async () => {
    if (!pasteText.trim()) return;
    setUploading(true);
    try {
      const r = await fetch(`${API}/ingest-text`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: pasteText, title: pasteTitle || "Pasted Text" }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail);
      setStatus({ type: "success", text: d.message });
      setPasteText(""); setPasteTitle(""); setPasteMode(false);
      fetchDocs();
    } catch (e) {
      setStatus({ type: "error", text: e.message });
    } finally {
      setUploading(false);
      setTimeout(() => setStatus(null), 4000);
    }
  };

  const clearAll = async () => {
    await fetch(`${API}/documents`, { method: "DELETE" });
    setDocs([]);
    setMessages([{ role: "assistant", content: "All documents cleared. Upload new ones to begin." }]);
  };

  const sendQuery = async () => {
    const q = input.trim();
    if (!q || loading) return;
    setInput("");
    setMessages(prev => [...prev, { role: "user", content: q }]);
    setLoading(true);
    try {
      const r = await fetch(`${API}/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, mode }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.detail);
      setMessages(prev => [...prev, { role: "assistant", content: d.answer, sources: d.sources }]);
    } catch (e) {
      setMessages(prev => [...prev, { role: "assistant", content: `⚠️ Error: ${e.message}` }]);
    } finally {
      setLoading(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  };

  const handleKey = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendQuery(); } };

  const handleDrop = (e) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) uploadFile(file);
  };

  return (
    <div style={{
      display: "flex", height: "100vh", fontFamily: "'IBM Plex Mono', 'Courier New', monospace",
      background: "#020817", color: "#e2e8f0", overflow: "hidden",
    }}>
      {/* ── Sidebar ── */}
      <div style={{
        width: 280, background: "#14171f", borderRight: "1px solid #0f172a",
        display: "flex", flexDirection: "column", flexShrink: 0,
      }}>
        {/* Logo */}
        <div style={{ padding: "20px 18px 14px", borderBottom: "1px solid #0f172a" }}>
          <div style={{ fontSize: 11, letterSpacing: 3, color: "#6366f1", fontWeight: 700, marginBottom: 4 }}>
            RAG ASSISTANT
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: "#f1f5f9", lineHeight: 1.2 }}>
            Research · Enterprise
          </div>
          
        </div>

        {/* Mode selector */}
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #0f172a" }}>
          <div style={{ fontSize: 10, letterSpacing: 2, color: "#475569", marginBottom: 8 }}>QUERY MODE</div>
          {MODES.map(m => (
            <div key={m.id}
              onClick={() => setMode(m.id)}
              style={{
                display: "flex", alignItems: "center", gap: 10,
                padding: "8px 10px", borderRadius: 8, cursor: "pointer", marginBottom: 4,
                background: mode === m.id ? "rgba(99,102,241,0.15)" : "transparent",
                border: mode === m.id ? "1px solid rgba(99,102,241,0.3)" : "1px solid transparent",
                transition: "all 0.15s",
              }}>
              <span style={{ fontSize: 16 }}>{m.icon}</span>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600, color: mode === m.id ? "#a5b4fc" : "#94a3b8" }}>
                  {m.label}
                </div>
                <div style={{ fontSize: 10, color: "#475569" }}>{m.desc}</div>
              </div>
            </div>
          ))}
        </div>

        {/* Upload zone */}
        <div style={{ padding: "14px 18px", borderBottom: "1px solid #0f172a" }}>
          <div style={{ fontSize: 10, letterSpacing: 2, color: "#475569", marginBottom: 10 }}>DOCUMENTS</div>
          <div
            onDragOver={e => e.preventDefault()}
            onDrop={handleDrop}
            onClick={() => fileRef.current.click()}
            style={{
              border: "1px dashed #1e3a5f", borderRadius: 10, padding: "16px 10px",
              textAlign: "center", cursor: "pointer", background: "rgba(99,102,241,0.03)",
              transition: "all 0.2s",
            }}
            onMouseEnter={e => e.currentTarget.style.borderColor = "#6366f1"}
            onMouseLeave={e => e.currentTarget.style.borderColor = "#1e3a5f"}
          >
            <div style={{ fontSize: 22, marginBottom: 6 }}>📂</div>
            <div style={{ fontSize: 11, color: "#64748b" }}>Drop PDF/TXT/MD or click</div>
            {uploading && <div style={{ fontSize: 10, color: "#6366f1", marginTop: 4 }}>Processing…</div>}
          </div>
          <input ref={fileRef} type="file" accept=".pdf,.txt,.md" style={{ display: "none" }}
            onChange={e => { if (e.target.files[0]) uploadFile(e.target.files[0]); e.target.value = ""; }} />

          <button onClick={() => setPasteMode(!pasteMode)} style={{
            width: "100%", marginTop: 8, padding: "7px", borderRadius: 8,
            background: "rgba(99,102,241,0.08)", border: "1px solid rgba(99,102,241,0.2)",
            color: "#818cf8", fontSize: 11, cursor: "pointer", fontFamily: "inherit",
          }}>
            ✏️ Paste text / abstract
          </button>

          {pasteMode && (
            <div style={{ marginTop: 8 }}>
              <input value={pasteTitle} onChange={e => setPasteTitle(e.target.value)}
                placeholder="Title (optional)"
                style={{
                  width: "100%", background: "#0f172a", border: "1px solid #1e293b",
                  borderRadius: 6, padding: "6px 8px", color: "#e2e8f0", fontSize: 11,
                  fontFamily: "inherit", marginBottom: 6, boxSizing: "border-box",
                }} />
              <textarea value={pasteText} onChange={e => setPasteText(e.target.value)}
                placeholder="Paste your text here…"
                rows={4}
                style={{
                  width: "100%", background: "#0f172a", border: "1px solid #1e293b",
                  borderRadius: 6, padding: "6px 8px", color: "#e2e8f0", fontSize: 11,
                  fontFamily: "inherit", resize: "vertical", boxSizing: "border-box",
                }} />
              <button onClick={ingestPaste} style={{
                width: "100%", marginTop: 6, padding: "7px",
                background: "linear-gradient(135deg,#4f46e5,#7c3aed)",
                border: "none", borderRadius: 6, color: "#fff", fontSize: 11,
                cursor: "pointer", fontFamily: "inherit",
              }}>Ingest Text</button>
            </div>
          )}
        </div>

        {/* Doc list */}
        <div style={{ flex: 1, overflowY: "auto", padding: "10px 18px" }}>
          {docs.length === 0
            ? <div style={{ fontSize: 11, color: "#334155", textAlign: "center", marginTop: 16 }}>No documents loaded</div>
            : docs.map((d, i) => (
              <div key={i} style={{
                padding: "8px 10px", borderRadius: 8, marginBottom: 6,
                background: "rgba(99,102,241,0.06)", border: "1px solid #0f172a",
              }}>
                <div style={{ fontSize: 11, color: "#a5b4fc", fontWeight: 600, wordBreak: "break-word" }}>{d.name}</div>
                <div style={{ fontSize: 10, color: "#475569", marginTop: 2 }}>
                  {d.chunks} chunks · {d.pages} page{d.pages !== 1 ? "s" : ""}
                </div>
              </div>
            ))
          }
        </div>

        {docs.length > 0 && (
          <div style={{ padding: "10px 18px", borderTop: "1px solid #0f172a" }}>
            <button onClick={clearAll} style={{
              width: "100%", padding: "7px", borderRadius: 8,
              background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.2)",
              color: "#f87171", fontSize: 11, cursor: "pointer", fontFamily: "inherit",
            }}>🗑 Clear all documents</button>
          </div>
        )}

        {/* Status toast */}
        {status && (
          <div style={{
            margin: "0 18px 14px",
            padding: "8px 12px", borderRadius: 8, fontSize: 11,
            background: status.type === "error" ? "rgba(239,68,68,0.12)" : "rgba(34,197,94,0.12)",
            border: `1px solid ${status.type === "error" ? "rgba(239,68,68,0.3)" : "rgba(34,197,94,0.3)"}`,
            color: status.type === "error" ? "#f87171" : "#86efac",
          }}>
            {status.text}
          </div>
        )}
      </div>

      {/* ── Chat area ── */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
        {/* Header */}
        <div style={{
          padding: "14px 24px", borderBottom: "1px solid #0f172a",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          background: "rgba(10,15,30,0.6)", backdropFilter: "blur(12px)",
        }}>
          <div>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#f1f5f9" }}>
              {MODES.find(m => m.id === mode)?.icon} {MODES.find(m => m.id === mode)?.label} Mode
            </span>
            <span style={{ fontSize: 11, color: "#475569", marginLeft: 12 }}>
              {docs.length} doc{docs.length !== 1 ? "s" : ""} · {docs.reduce((a, d) => a + d.chunks, 0)} chunks indexed
            </span>
          </div>
      
        </div>

        {/* Messages */}
        <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
          {messages.map((msg, i) => <Message key={i} msg={msg} />)}
          {loading && (
            <div style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 20 }}>
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: "linear-gradient(135deg,#0f172a,#1e293b)",
                border: "1px solid #334155", display: "flex", alignItems: "center", justifyContent: "center",
              }}>🔬</div>
              <div style={{
                background: "rgba(15,23,42,0.8)", border: "1px solid #1e293b",
                borderRadius: "4px 16px 16px 16px", padding: "14px 18px",
                color: "#6366f1", fontSize: 14,
              }}>
                <span style={{ animation: "pulse 1s infinite" }}>Retrieving from vector store</span>
                <span style={{ marginLeft: 6 }}>
                  {["⠋","⠙","⠹","⠸","⠼","⠴","⠦","⠧","⠇","⠏"][Math.floor(Date.now()/100) % 10]}
                </span>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div style={{
          padding: "14px 24px 18px",
          borderTop: "1px solid #0f172a",
          background: "rgba(10,15,30,0.8)", backdropFilter: "blur(12px)",
        }}>
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder={docs.length === 0
                ? "Upload a document first, then ask your question…"
                : "Ask about your documents… (Enter to send, Shift+Enter for newline)"}
              rows={1}
              style={{
                flex: 1, background: "#0a0f1e", border: "1px solid #1e293b",
                borderRadius: 12, padding: "12px 16px", color: "#e2e8f0",
                fontSize: 13, fontFamily: "inherit", resize: "none",
                outline: "none", lineHeight: 1.5, minHeight: 46, maxHeight: 140,
                transition: "border-color 0.2s",
              }}
              onFocus={e => e.target.style.borderColor = "#6366f1"}
              onBlur={e => e.target.style.borderColor = "#1e293b"}
              onInput={e => {
                e.target.style.height = "auto";
                e.target.style.height = Math.min(e.target.scrollHeight, 140) + "px";
              }}
            />
            <button
              onClick={sendQuery}
              disabled={loading || !input.trim()}
              style={{
                padding: "12px 20px", borderRadius: 12, border: "none",
                background: loading || !input.trim()
                  ? "#1e293b"
                  : "linear-gradient(135deg,#4f46e5,#7c3aed)",
                color: loading || !input.trim() ? "#475569" : "#fff",
                fontSize: 18, cursor: loading || !input.trim() ? "not-allowed" : "pointer",
                transition: "all 0.2s", flexShrink: 0, height: 46,
              }}
            >
              ➤
            </button>
          </div>
          <div style={{ fontSize: 10, color: "#334155", marginTop: 8, textAlign: "right" }}>
            Powered by LangChain ConversationalRetrievalChain · FAISS · HuggingFace Embeddings
          </div>
        </div>
      </div>

      <style>{`
        * { box-sizing: border-box; }
        ::-webkit-scrollbar { width: 4px; }
        ::-webkit-scrollbar-track { background: transparent; }
        ::-webkit-scrollbar-thumb { background: #1e293b; border-radius: 4px; }
        @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.5} }
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;600;700&display=swap');
      `}</style>
    </div>
  );
}