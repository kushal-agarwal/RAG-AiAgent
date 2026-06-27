import { GraphState, ExecutionStep, ApiUsageStats } from "./state";
import { embedQuery, getRetriesTotal } from "@/lib/gemini";
import { queryVectors } from "@/lib/pinecone";

/**
 * Retrieval Agent — Optimized for minimal Gemini API usage.
 *
 * Optimizations applied:
 *  • Uses singleton `getEmbeddingModel()` via `embedQuery()` — no new instances.
 *  • Single Gemini embedding call for the query vector.
 *  • Single Pinecone query call with configurable Top-K.
 *  • Metadata filters for userId / docId / namespace isolation.
 *  • Writes ApiUsageStats delta to GraphState.
 */
export async function retrievalAgent(state: GraphState): Promise<Partial<GraphState>> {
  const retriesAtEntry = getRetriesTotal();

  try {
    if (!state.query?.trim()) {
      throw new Error("No search query present in current state.");
    }

    // ── 1. Embed the query with ONE Gemini call (singleton model) ────────────
    const queryVector = await embedQuery(state.query);

    // ── 2. Build metadata filter for namespace / user / document isolation ───
    const namespace  = (state.metadata?.namespace as string) ?? "rag-lab-default";
    const docId      = state.uploadedDocument?.name ?? (state.metadata?.docId as string);
    const userId     = state.metadata?.userId as string;
    const indexName = (state.metadata?.indexName as string) ?? (process.env.PINECONE_INDEX_NAME ?? "rag-lab-index");
    const topK       = state.topK ?? 3;

    const filter: Record<string, any> = {};
    if (docId)   filter.docId   = { $eq: docId };
    if (userId)  filter.userId  = { $eq: userId };

    // ── 3. Query Pinecone (singleton client via queryVectors helper) ─────────
    const queryResponse = await queryVectors(
      indexName,
      namespace,
      queryVector,
      topK,
      Object.keys(filter).length > 0 ? filter : undefined
    );

    // ── 4. Extract results ───────────────────────────────────────────────────
    const retrievedChunks: string[] = [];
    const similarityScores: number[]  = [];

    for (const match of queryResponse.matches ?? []) {
      retrievedChunks.push((match.metadata?.text as string) ?? "");
      similarityScores.push(match.score ?? 0);
    }

    // ── 5. Build ApiUsage delta ──────────────────────────────────────────────
    const retriesDelta = getRetriesTotal() - retriesAtEntry;
    const usageDelta: Partial<ApiUsageStats> = {
      embeddingRequestsSent: 1,      // one embedQuery call
      totalChunksEmbedded:   1,      // one query string embedded
      pineconeQueryCalls:    1,
      retriesTotal:          retriesDelta,
    };

    const stepUpdate: ExecutionStep = {
      agentName: "retrievalAgent",
      timestamp: new Date().toISOString(),
      status:    "success",
      message:
        `Retrieved ${retrievedChunks.length} chunks from Pinecone. ` +
        `Top score: ${(similarityScores[0] ?? 0).toFixed(4)}`,
    };

    return {
      retrievedChunks,
      similarityScores,
      currentStep:      "retrieval",
      executionHistory: [stepUpdate],
      apiUsage: mergeApiUsage(state.apiUsage, usageDelta),
    };

  } catch (error: any) {
    const retriesDelta = getRetriesTotal() - retriesAtEntry;
    const errorStep: ExecutionStep = {
      agentName: "retrievalAgent",
      timestamp: new Date().toISOString(),
      status:    "failed",
      message:   `Retrieval failed: ${error.message}`,
    };

    return {
      currentStep:      "retrieval",
      executionHistory: [errorStep],
      errors:           [error.message ?? "Unknown error during retrieval"],
      apiUsage: mergeApiUsage(state.apiUsage, { retriesTotal: retriesDelta }),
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
