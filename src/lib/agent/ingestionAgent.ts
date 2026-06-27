import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { GraphState, ExecutionStep, ApiUsageStats } from "./state";
import { embedBatch, getRetriesTotal, resetRetriesTotal } from "@/lib/gemini";
import { upsertVectors } from "@/lib/pinecone";
import {
  sha256,
  getCachedDocument,
  setCachedDocument,
  diffChunks,
  updateCachedDocument,
} from "@/lib/cache/embeddingCache";

/**
 * Ingestion Agent — Optimized for minimal Gemini API usage.
 *
 * Optimization chain:
 *  1. SHA-256 hash the raw text to look up the document embedding cache.
 *  2. If a full cache hit → return stored embeddings/vectorIds with zero API calls.
 *  3. If a partial hit   → diff chunks, embed ONLY the changed ones (one batch call).
 *  4. If a full miss     → embed all chunks in a SINGLE batched Gemini API call.
 *  5. Dedup-aware Pinecone upsert via ID pre-fetch to skip already-stored vectors.
 *  6. Persist updated embeddings into the in-memory cache for future reuse.
 *  7. Write ApiUsageStats to GraphState for educational visualization.
 */
export async function ingestionAgent(state: GraphState): Promise<Partial<GraphState>> {
  // Snapshot retries at entry so we can compute delta at exit
  const retriesAtEntry = getRetriesTotal();

  try {
    // ── 0. Input validation ─────────────────────────────────────────────────
    const rawText = state.rawText ?? "";
    if (!rawText.trim()) {
      throw new Error("No raw text content available for ingestion.");
    }

    // ── 1. Text cleaning ────────────────────────────────────────────────────
    const cleanText = rawText
      .replace(/\r\n/g, "\n")
      .replace(/[^\x20-\x7E\n]/g, "")  // strip non-printable characters
      .replace(/\n\s*\n/g, "\n\n")      // compact blank lines
      .trim();

    // ── 2. Chunking ─────────────────────────────────────────────────────────
    const chunkSize    = state.chunkSize ?? 500;
    const chunkOverlap = Math.floor(chunkSize * 0.1); // 10% overlap

    const splitter = new RecursiveCharacterTextSplitter({ chunkSize, chunkOverlap });
    const chunks = await splitter.splitText(cleanText);
    if (chunks.length === 0) throw new Error("Splitter yielded 0 chunks.");

    // ── 3. SHA-256 document hash ─────────────────────────────────────────────
    const docHash    = sha256(rawText);
    const cachedDoc  = getCachedDocument(rawText);

    // ── 4. Derive IDs & namespace ────────────────────────────────────────────
    const docId    = state.uploadedDocument?.name ?? "unnamed-document";
    const userId   = (state.metadata?.userId   as string) ?? "anonymous-student";
    const namespace = (state.metadata?.namespace as string) ?? "rag-lab-default";
    const indexName = (state.metadata?.indexName as string) ?? (process.env.PINECONE_INDEX_NAME ?? "rag-lab-index");

    const vectorIdFor = (i: number) => `${userId}_${docId}_chunk_${i}`;

    // ── 5. Determine which chunks need fresh embeddings ──────────────────────
    let allEmbeddings: number[][];
    let embeddingRequestsSent = 0;
    let totalChunksEmbedded   = 0;
    let embeddingCacheHits    = 0;
    let embeddingCacheMisses  = 0;
    let existingVectorIdSet   = new Set<string>();

    if (cachedDoc) {
      // ── 5a. Partial or full cache hit ──────────────────────────────────────
      const { cachedEmbeddings, newChunkIndices, cacheHits, existingVectorIds } =
        diffChunks(cachedDoc, chunks);

      embeddingCacheHits   = cacheHits;
      embeddingCacheMisses = newChunkIndices.length;
      existingVectorIdSet  = new Set(existingVectorIds);

      if (newChunkIndices.length === 0) {
        // ── Full cache hit: zero embedding API calls ─────────────────────────
        allEmbeddings = cachedEmbeddings as number[][];

        const stepUpdate: ExecutionStep = {
          agentName:  "ingestionAgent",
          timestamp:  new Date().toISOString(),
          status:     "success",
          message:    `Full cache hit for document '${docId}'. ` +
                      `Reused ${cacheHits} embeddings — 0 Gemini calls made.`,
        };

        const retriesDelta = getRetriesTotal() - retriesAtEntry;
        const usageDelta: Partial<ApiUsageStats> = {
          embeddingRequestsSent: 0,
          totalChunksEmbedded:   0,
          embeddingCacheHits:    cacheHits,
          embeddingCacheMisses:  0,
          retriesTotal:          retriesDelta,
        };

        return {
          cleanText,
          chunks,
          embeddings:   allEmbeddings,
          vectorIds:    chunks.map((_, i) => vectorIdFor(i)),
          currentStep:  "ingestion",
          executionHistory: [stepUpdate],
          apiUsage: mergeApiUsage(state.apiUsage, usageDelta),
        };
      }

      // ── 5b. Partial cache hit: embed only the changed chunks ────────────────
      const chunksToEmbed = newChunkIndices.map((i) => chunks[i]);
      const freshEmbeddings = await embedBatch(chunksToEmbed);   // ONE batched call
      embeddingRequestsSent = 1;
      totalChunksEmbedded   = chunksToEmbed.length;

      // Merge fresh embeddings back into the full array
      allEmbeddings = cachedEmbeddings.map((cached, i) => {
        if (cached !== null) return cached;
        const freshIdx = newChunkIndices.indexOf(i);
        return freshEmbeddings[freshIdx];
      });

    } else {
      // ── 5c. Full cache miss: batch-embed all chunks in ONE call ─────────────
      allEmbeddings         = await embedBatch(chunks);
      embeddingRequestsSent = 1;
      totalChunksEmbedded   = chunks.length;
      embeddingCacheMisses  = chunks.length;
    }

    // ── 6. Build Pinecone records ────────────────────────────────────────────
    const vectorIds = chunks.map((_, i) => vectorIdFor(i));

    const records = chunks.map((chunk, i) => ({
      id:     vectorIds[i],
      values: allEmbeddings[i],
      metadata: {
        text:       chunk,
        userId,
        docId,
        chunkIndex: i,
        docHash,
      },
    }));

    // ── 7. Dedup-aware upsert (optimization #6) ──────────────────────────────
    const { upserted, skipped } = await upsertVectors(indexName, namespace, records);

    // ── 8. Update in-memory embedding cache ──────────────────────────────────
    if (cachedDoc) {
      updateCachedDocument(rawText, chunks, allEmbeddings, vectorIds);
    } else {
      setCachedDocument(rawText, chunks, allEmbeddings, vectorIds);
    }

    // ── 9. Compute ApiUsage delta ─────────────────────────────────────────────
    const retriesDelta = getRetriesTotal() - retriesAtEntry;
    const usageDelta: Partial<ApiUsageStats> = {
      embeddingRequestsSent,
      totalChunksEmbedded,
      embeddingCacheHits,
      embeddingCacheMisses,
      pineconeUpsertCalls:       1,
      pineconeDuplicatesSkipped: skipped,
      retriesTotal:              retriesDelta,
    };

    const stepUpdate: ExecutionStep = {
      agentName: "ingestionAgent",
      timestamp: new Date().toISOString(),
      status:    "success",
      message:
        `Ingested ${chunks.length} chunks (${embeddingCacheHits} cached, ` +
        `${embeddingCacheMisses} re-embedded). ` +
        `Upserted ${upserted}, skipped ${skipped} duplicates in Pinecone.`,
    };

    return {
      cleanText,
      chunks,
      embeddings:  allEmbeddings,
      vectorIds,
      currentStep: "ingestion",
      executionHistory: [stepUpdate],
      apiUsage: mergeApiUsage(state.apiUsage, usageDelta),
    };

  } catch (error: any) {
    const retriesDelta = getRetriesTotal() - retriesAtEntry;

    const errorStep: ExecutionStep = {
      agentName: "ingestionAgent",
      timestamp: new Date().toISOString(),
      status:    "failed",
      message:   `Ingestion failed: ${error.message}`,
    };

    return {
      currentStep:      "ingestion",
      executionHistory: [errorStep],
      errors:           [error.message ?? "Unknown error during ingestion"],
      apiUsage: mergeApiUsage(state.apiUsage, { retriesTotal: retriesDelta }),
    };
  }
}

// ─── Internal helper ──────────────────────────────────────────────────────────

/**
 * Merges a delta of partial ApiUsageStats fields into the current state snapshot.
 * Adds numeric values together; treats undefined delta fields as 0.
 */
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
