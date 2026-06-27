"use client";

import React, { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { GraphState, UploadedDocument, createEmptyApiUsage } from "@/lib/agent/state";

export default function RagLabDashboard() {
  // --- Graph State & UI States ---
  const [state, setState] = useState<GraphState>({
    uploadedDocument: null,
    rawText: "",
    cleanText: "",
    chunks: [],
    embeddings: [],
    vectorIds: [],
    query: "",
    retrievedChunks: [],
    similarityScores: [],
    constructedPrompt: "",
    generatedAnswer: "",
    metadata: { userId: "student-1", namespace: "user-student-1", indexName: "rag-lab-index" },
    chunkSize: 500,
    topK: 3,
    currentStep: "idle",
    executionHistory: [],
    errors: [],
    apiUsage: createEmptyApiUsage(),
  });

  const [inputText, setInputText] = useState("");
  const [fileName, setFileName] = useState("sample_curriculum.txt");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [historyRuns, setHistoryRuns] = useState<any[]>([]);
  const [profile, setProfile] = useState<any>(null);
  
  // Controls parameter overrides during Inspection
  const [overrideChunkSize, setOverrideChunkSize] = useState(500);
  const [overrideTopK, setOverrideTopK] = useState(3);

  // Fetch Profile & History
  useEffect(() => {
    fetchProfile();
    fetchHistory();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await fetch("/api/profile?userId=student-1");
      const data = await res.json();
      setProfile(data);
    } catch (e) {
      console.error(e);
    }
  };

  const fetchHistory = async () => {
    try {
      const res = await fetch("/api/history?userId=student-1");
      const data = await res.json();
      setHistoryRuns(data.runs || []);
    } catch (e) {
      console.error(e);
    }
  };

  // --- Actions ---
  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    setIsLoading(true);
    try {
      const doc: UploadedDocument = {
        name: fileName,
        size: new Blob([inputText]).size,
        type: "text/plain",
        lastModified: Date.now(),
      };

      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document: doc,
          rawText: inputText,
          chunkSize: state.chunkSize,
          topK: state.topK,
          userId: "student-1",
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setState(data);
      } else {
        alert(data.error || "Upload failed");
      }
    } catch (error: any) {
      alert("Error occurred: " + error.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStepGraph = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/rag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          state,
          queryOverride: searchQuery || undefined,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setState(data);
        if (data.currentStep === "completed" && searchQuery) {
          // Save to history list
          await fetch("/api/history", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: "student-1",
              query: searchQuery,
              answer: data.generatedAnswer,
              history: data.executionHistory,
            }),
          });
          fetchHistory();
        }
      }
    } catch (error: any) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResumeGraph = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          state,
          chunkSizeOverride: overrideChunkSize,
          topKOverride: overrideTopK,
        }),
      });

      const data = await res.json();
      if (res.ok) {
        setState(data);
      }
    } catch (error: any) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setState({
      uploadedDocument: null,
      rawText: "",
      cleanText: "",
      chunks: [],
      embeddings: [],
      vectorIds: [],
      query: "",
      retrievedChunks: [],
      similarityScores: [],
      constructedPrompt: "",
      generatedAnswer: "",
      metadata: { userId: "student-1", namespace: "user-student-1", indexName: "rag-lab-index" },
      chunkSize: 500,
      topK: 3,
      currentStep: "idle",
      executionHistory: [],
      errors: [],
      apiUsage: createEmptyApiUsage(),
    });
    setSearchQuery("");
  };

  const formatVectorValue = (num: number) => num.toFixed(4);

  return (
    <div className="workspace-wrapper">
      {/* BACKGROUND EFFECTS */}
      <div className="glow-container">
        <div className="glow-sphere sphere-1"></div>
        <div className="glow-sphere sphere-2"></div>
      </div>

      {/* HEADER SECTION */}
      <header className="main-header glass-card">
        <div className="header-brand">
          <div className="logo-icon">🚀</div>
          <div>
            <h1>RAG Lab</h1>
            <p className="subtitle">Visualizing the mechanics of Retrieval-Augmented Generation</p>
          </div>
        </div>

        {profile && (
          <div className="profile-badge">
            <div className="profile-avatar">👤</div>
            <div className="profile-info">
              <span className="profile-name">{profile.name}</span>
              <span className="profile-role">{profile.role}</span>
            </div>
          </div>
        )}
      </header>

      {/* DASHBOARD GRID */}
      <div className="dashboard-grid">
        
        {/* LEFT COLUMN: Controls & Graph */}
        <div className="left-panel">
          
          {state.errors && state.errors.length > 0 && (
            <div className="glass-card section-card error-alert-banner">
              <h3 style={{ color: "#f87171", marginBottom: "0.5rem" }}>⚠️ Execution Error</h3>
              <p style={{ fontSize: "0.9rem", color: "var(--text-secondary)", marginBottom: "0.75rem" }}>
                {state.errors[state.errors.length - 1]}
              </p>
              <button 
                className="btn btn-secondary" 
                style={{ width: "100%", borderColor: "#ef4444" }} 
                onClick={() => setState({ ...state, errors: [] })}
              >
                Clear Error & Retry
              </button>
            </div>
          )}
          
          {/* WORKFLOW GRAPH */}
          <section className="glass-card section-card">
            <h2>Workflow Orchestration Graph</h2>
            <div className="graph-viz">
              {[
                { id: "supervisor", label: "Supervisor Agent", icon: "🤖", color: "var(--accent-supervisor)" },
                { id: "ingestion", label: "Ingestion Agent", icon: "📦", color: "var(--accent-ingestion)" },
                { id: "retrieval", label: "Retrieval Agent", icon: "🔍", color: "var(--accent-retrieval)" },
                { id: "generation", label: "Generation Agent", icon: "✍️", color: "var(--accent-generation)" },
                { id: "inspection", label: "Inspection Node (HITL)", icon: "👁️", color: "var(--accent-inspection)" },
              ].map((node) => {
                const isActive = state.currentStep === node.id;
                return (
                  <motion.div
                    key={node.id}
                    className={`graph-node ${isActive ? "active" : ""}`}
                    animate={{
                      scale: isActive ? 1.05 : 1,
                      borderColor: isActive ? node.color : "var(--panel-border)",
                    }}
                    transition={{ duration: 0.3 }}
                  >
                    <span className="node-icon">{node.icon}</span>
                    <div className="node-details">
                      <span className="node-name">{node.label}</span>
                      {isActive && <span className="node-pulse" style={{ backgroundColor: node.color }}></span>}
                    </div>
                  </motion.div>
                );
              })}
            </div>

            <div className="workflow-actions">
              <button
                className="btn btn-primary"
                onClick={handleStepGraph}
                disabled={isLoading || !state.uploadedDocument}
              >
                {isLoading ? "Running Node..." : "Execute Next Agent Stage ⚡"}
              </button>
              <button className="btn btn-secondary" onClick={handleReset}>
                Reset Sandbox
              </button>
            </div>
          </section>

          {/* DOCUMENT UPLOADER */}
          <section className="glass-card section-card">
            <h2>Document Ingest Sandbox</h2>
            {!state.uploadedDocument ? (
              <form onSubmit={handleUpload} className="upload-form">
                <div className="form-group">
                  <label htmlFor="fileName">Document Name</label>
                  <input
                    id="fileName"
                    type="text"
                    value={fileName}
                    onChange={(e) => setFileName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="rawText">Document Text Content</label>
                  <textarea
                    id="rawText"
                    rows={6}
                    placeholder="Paste textbook page, curriculum overview, or curriculum guidelines here..."
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    required
                  ></textarea>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Chunk Size (tokens)</label>
                    <input
                      type="number"
                      value={state.chunkSize}
                      onChange={(e) => setState({ ...state, chunkSize: Number(e.target.value) })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Top K Chunks</label>
                    <input
                      type="number"
                      value={state.topK}
                      onChange={(e) => setState({ ...state, topK: Number(e.target.value) })}
                    />
                  </div>
                </div>
                <div className="form-row">
                  <div className="form-group">
                    <label>Pinecone Index Name</label>
                    <input
                      type="text"
                      placeholder="rag-lab-index"
                      value={(state.metadata?.indexName as string) || ""}
                      onChange={(e) => setState({
                        ...state,
                        metadata: { ...state.metadata, indexName: e.target.value }
                      })}
                    />
                  </div>
                  <div className="form-group">
                    <label>Pinecone Namespace</label>
                    <input
                      type="text"
                      placeholder="rag-lab-default"
                      value={(state.metadata?.namespace as string) || ""}
                      onChange={(e) => setState({
                        ...state,
                        metadata: { ...state.metadata, namespace: e.target.value }
                      })}
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-submit" disabled={isLoading}>
                  Upload & Parse Document
                </button>
              </form>
            ) : (
              <div className="document-summary">
                <div className="summary-row">
                  <span>File: <strong>{state.uploadedDocument.name}</strong></span>
                  <span>Size: {state.uploadedDocument.size} bytes</span>
                </div>
                <div className="summary-row">
                  <span>Chunk Settings: {state.chunkSize} tokens</span>
                  <span>Top-K Matches: {state.topK}</span>
                </div>
              </div>
            )}
          </section>

          {/* HUMAN IN THE LOOP INSPECTION CONTROLS */}
          <AnimatePresence>
            {state.currentStep === "inspection" && (
              <motion.section
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="glass-card section-card inspection-highlight"
              >
                <h2>⚠️ Execution Interrupted (Human-In-The-Loop)</h2>
                <p>The workflow has paused at the inspection checkpoint. Confirm or override configurations before resuming.</p>
                
                <div className="form-row">
                  <div className="form-group">
                    <label>Adjust Chunk Size</label>
                    <input
                      type="number"
                      value={overrideChunkSize}
                      onChange={(e) => setOverrideChunkSize(Number(e.target.value))}
                    />
                  </div>
                  <div className="form-group">
                    <label>Adjust Top-K Results</label>
                    <input
                      type="number"
                      value={overrideTopK}
                      onChange={(e) => setOverrideTopK(Number(e.target.value))}
                    />
                  </div>
                </div>

                <button className="btn btn-confirm" onClick={handleResumeGraph} disabled={isLoading}>
                  Confirm & Resume Graph Pipeline ▶️
                </button>
              </motion.section>
            )}
          </AnimatePresence>

          {/* USER SEARCH QUERY */}
          {state.chunks.length > 0 && (
            <section className="glass-card section-card">
              <h2>Ask the RAG Pipeline</h2>
              <div className="search-box">
                <input
                  type="text"
                  placeholder="Type your question relative to the document context..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                <button className="btn btn-search" onClick={handleStepGraph} disabled={isLoading || !searchQuery.trim()}>
                  Submit Query
                </button>
              </div>
            </section>
          )}

          {/* TIMELINE */}
          <section className="glass-card section-card">
            <h2>Execution Log Timeline</h2>
            <div className="timeline-list">
              {state.executionHistory.length === 0 && <p className="empty-text">No timeline logs generated yet.</p>}
              {state.executionHistory.map((step, idx) => (
                <div key={idx} className={`timeline-item ${step.status}`}>
                  <span className="timeline-marker"></span>
                  <div className="timeline-content">
                    <div className="timeline-header">
                      <strong>{step.agentName}</strong>
                      <span className="timestamp">{new Date(step.timestamp).toLocaleTimeString()}</span>
                    </div>
                    <p className="message">{step.message}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Visualizers */}
        <div className="right-panel">
          
          {/* CHUNK VIEWER */}
          <section className="glass-card section-card visual-card">
            <h2>Ingested Document Chunks ({state.chunks.length})</h2>
            <div className="chunk-list scrollable">
              {state.chunks.length === 0 && <p className="empty-text">Chunks will populate after document parsing.</p>}
              {state.chunks.map((chunk, index) => (
                <div key={index} className="chunk-item">
                  <span className="badge">Chunk {index}</span>
                  <p className="chunk-text">{chunk}</p>
                </div>
              ))}
            </div>
          </section>

          {/* EMBEDDING VIEWER */}
          <section className="glass-card section-card visual-card">
            <h2>Generated Embedding Vectors ({state.embeddings.length})</h2>
            <div className="embedding-list scrollable">
              {state.embeddings.length === 0 && <p className="empty-text">Vectors will show after model embedding execution.</p>}
              {state.embeddings.map((vector, index) => (
                <div key={index} className="vector-item">
                  <strong>Vector {index} (ID: {state.vectorIds[index]?.slice(0, 15)}...)</strong>
                  <div className="vector-values">
                    {vector.slice(0, 8).map((val, idx) => (
                      <span key={idx} className="val-pill">{formatVectorValue(val)}</span>
                    ))}
                    <span>... ({vector.length} dimensions)</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* SIMILARITY VIEWER */}
          <section className="glass-card section-card visual-card">
            <h2>Query Match Results & Similarity Scores</h2>
            <div className="retrieval-list scrollable">
              {state.retrievedChunks.length === 0 && <p className="empty-text">Similarity search results will show after retrieval execution.</p>}
              {state.retrievedChunks.map((chunk, index) => (
                <div key={index} className="retrieved-item">
                  <div className="score-header">
                    <span className="score-badge">Match {index + 1}</span>
                    <span className="score-value">Cosine Score: <strong>{(state.similarityScores[index] ?? 0).toFixed(4)}</strong></span>
                  </div>
                  <p className="chunk-text">{chunk}</p>
                </div>
              ))}
            </div>
          </section>

          {/* PROMPT VIEWER */}
          <section className="glass-card section-card visual-card">
            <h2>Assembled System Prompt</h2>
            <div className="prompt-display scrollable">
              {!state.constructedPrompt ? (
                <p className="empty-text">Prompt string will display prior to sending to LLM.</p>
              ) : (
                <pre className="raw-code">{state.constructedPrompt}</pre>
              )}
            </div>
          </section>

          {/* ANSWER VIEWER */}
          <section className="glass-card section-card visual-card answer-card">
            <h2>Grounded Model Output</h2>
            {!state.generatedAnswer ? (
              <p className="empty-text">Answer will show here after Gemini 2.5 Flash execution completes.</p>
            ) : (
              <div className="answer-wrapper">
                <p className="answer-text">{state.generatedAnswer}</p>
                {state.metadata?.confidenceScore && (
                  <div className="confidence-meter">
                    <span>Confidence Score:</span>
                    <strong className="score">{(Number(state.metadata.confidenceScore) * 100).toFixed(1)}%</strong>
                  </div>
                )}
                {state.metadata?.citations && (
                  <div className="citations-list">
                    <strong>Source Citations:</strong>
                    <ul>
                      {JSON.parse(state.metadata.citations as string).map((c: any, i: number) => (
                        <li key={i}>
                          <span className="citation-badge">Chunk {c.chunkIndex}</span>
                          <span className="snippet">"{c.textSnippet}"</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* HISTORICAL RUNS */}
          <section className="glass-card section-card visual-card">
            <h2>Previous Experiments ({historyRuns.length})</h2>
            <div className="history-list scrollable">
              {historyRuns.length === 0 && <p className="empty-text">No logged runs found for this user profile.</p>}
              {historyRuns.map((run) => (
                <div key={run.id} className="history-item">
                  <div className="history-meta">
                    <strong>Q: {run.query}</strong>
                    <span className="date">{new Date(run.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="history-ans">A: {run.answer.slice(0, 100)}...</p>
                </div>
              ))}
            </div>
          </section>

        </div>
      </div>
    </div>
  );
}
