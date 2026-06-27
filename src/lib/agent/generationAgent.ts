import { GraphState, ExecutionStep, ApiUsageStats } from "./state";
import { generateOnce, countTokens, getRetriesTotal } from "@/lib/gemini";

interface Citation {
  chunkIndex: number;
  textSnippet: string;
}

interface GenerationResponse {
  answer: string;
  citations: Citation[];
  confidenceScore: number; // 0.0 – 1.0
}

/**
 * Generation Agent — Optimized for exactly ONE Gemini generation request per query.
 *
 * Optimizations applied:
 *  • Uses `generateOnce()` — wraps singleton getChatModel(), no new instances.
 *  • Single LLM call per user query; no self-reflection or retry loops.
 *  • Requests structured JSON response to avoid a second parse/clean call.
 *  • Counts prompt tokens via `countTokens()` and writes to ApiUsageStats.
 *  • Writes generation ApiUsageStats delta to GraphState.
 */
export async function generationAgent(state: GraphState): Promise<Partial<GraphState>> {
  const retriesAtEntry = getRetriesTotal();

  try {
    if (!state.query?.trim()) {
      throw new Error("No search query present in current state.");
    }
    if (!state.retrievedChunks?.length) {
      throw new Error("No retrieved context chunks available for generation.");
    }

    // ── 1. Assemble grounded prompt ──────────────────────────────────────────
    const contextString = state.retrievedChunks
      .map((chunk, i) => `[Chunk ${i}]: ${chunk}`)
      .join("\n\n");

    const systemPrompt =
      `You are a precise, educational RAG answer generation module.\n` +
      `Your goal is to answer the User Question using ONLY the retrieved chunks provided.\n\n` +
      `Rules:\n` +
      `1. Your response MUST be strictly grounded in the retrieved chunks.\n` +
      `2. If the context does not contain enough info, state that explicitly.\n` +
      `3. Identify which specific chunk index was used for each statement and list it in citations.\n` +
      `4. Estimate an answer confidence score between 0.0 (no confidence) and 1.0 (fully grounded).\n` +
      `5. Never self-reflect, never regenerate, never call other agents.\n\n` +
      `Respond with EXACTLY this JSON structure — no prose outside the JSON:\n` +
      `{\n` +
      `  "answer": "A clear, detailed answer to the question",\n` +
      `  "citations": [{ "chunkIndex": 0, "textSnippet": "exact short snippet" }],\n` +
      `  "confidenceScore": 0.95\n` +
      `}`;

    const userPrompt =
      `Retrieved Context Chunks:\n${contextString}\n\n` +
      `User Question: ${state.query}`;

    // ── 2. Count prompt tokens for ApiUsageStats (no extra generation call) ──
    const promptTokens = await countTokens(`${systemPrompt}\n\n${userPrompt}`);

    // ── 3. Generate EXACTLY ONE response (singleton model via generateOnce) ───
    const rawContent = await generateOnce(systemPrompt, userPrompt, /* json= */ true);

    // ── 4. Parse structured JSON response ────────────────────────────────────
    const parsed: GenerationResponse = JSON.parse(rawContent);

    // ── 5. Build ApiUsage delta ──────────────────────────────────────────────
    const retriesDelta = getRetriesTotal() - retriesAtEntry;
    const usageDelta: Partial<ApiUsageStats> = {
      generationRequestsSent: 1,
      generationTokensUsed:   promptTokens,
      retriesTotal:           retriesDelta,
    };

    // ── 6. Store citations and confidence in metadata ─────────────────────────
    const updatedMetadata = {
      ...state.metadata,
      citations:       JSON.stringify(parsed.citations),
      confidenceScore: parsed.confidenceScore,
    };

    const stepUpdate: ExecutionStep = {
      agentName: "generationAgent",
      timestamp: new Date().toISOString(),
      status:    "success",
      message:
        `Generated grounded answer — confidence: ${(parsed.confidenceScore * 100).toFixed(1)}%. ` +
        `Tokens used: ~${promptTokens}.`,
    };

    return {
      constructedPrompt: `${systemPrompt}\n\n${userPrompt}`,
      generatedAnswer:   parsed.answer,
      metadata:          updatedMetadata,
      currentStep:       "generation",
      executionHistory:  [stepUpdate],
      apiUsage:          mergeApiUsage(state.apiUsage, usageDelta),
    };

  } catch (error: any) {
    const retriesDelta = getRetriesTotal() - retriesAtEntry;
    const errorStep: ExecutionStep = {
      agentName: "generationAgent",
      timestamp: new Date().toISOString(),
      status:    "failed",
      message:   `Generation failed: ${error.message}`,
    };

    return {
      currentStep:      "generation",
      executionHistory: [errorStep],
      errors:           [error.message ?? "Unknown error during generation"],
      apiUsage:         mergeApiUsage(state.apiUsage, { retriesTotal: retriesDelta }),
    };
  }
}

// ─── Internal helper ──────────────────────────────────────────────────────────

function mergeApiUsage(
  current: ApiUsageStats,
  delta: Partial<ApiUsageStats>
): ApiUsageStats {
  return {
    embeddingRequestsSent:     (current.embeddingRequestsSent     ?? 0) + (delta.embeddingRequestsSent     ?? 0),
    totalChunksEmbedded:       (current.totalChunksEmbedded       ?? 0) + (delta.totalChunksEmbedded       ?? 0),
    embeddingCacheHits:        (current.embeddingCacheHits        ?? 0) + (delta.embeddingCacheHits        ?? 0),
    embeddingCacheMisses:      (current.embeddingCacheMisses      ?? 0) + (delta.embeddingCacheMisses      ?? 0),
    generationRequestsSent:    (current.generationRequestsSent    ?? 0) + (delta.generationRequestsSent    ?? 0),
    generationTokensUsed:      (current.generationTokensUsed      ?? 0) + (delta.generationTokensUsed      ?? 0),
    pineconeUpsertCalls:       (current.pineconeUpsertCalls       ?? 0) + (delta.pineconeUpsertCalls       ?? 0),
    pineconeDuplicatesSkipped: (current.pineconeDuplicatesSkipped ?? 0) + (delta.pineconeDuplicatesSkipped ?? 0),
    pineconeQueryCalls:        (current.pineconeQueryCalls        ?? 0) + (delta.pineconeQueryCalls        ?? 0),
    retriesTotal:              (current.retriesTotal              ?? 0) + (delta.retriesTotal              ?? 0),
  };
}
