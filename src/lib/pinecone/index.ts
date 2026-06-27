import { Pinecone, PineconeRecord, RecordMetadata, QueryResponse } from "@pinecone-database/pinecone";
import { withRetry, getRetriesTotal } from "@/lib/gemini";

// ─── Singleton Pinecone client ────────────────────────────────────────────────
// Created once per server process. Never recreated between requests.
let pineconeInstance: Pinecone | null = null;

/**
 * Returns the shared Pinecone client singleton.
 * Initialised lazily on first call; reused on every subsequent call.
 */
export function getPineconeClient(): Pinecone {
  if (!pineconeInstance) {
    const apiKey = process.env.PINECONE_API_KEY;
    if (!apiKey) throw new Error("Missing PINECONE_API_KEY environment variable.");
    pineconeInstance = new Pinecone({ apiKey });
  }
  return pineconeInstance;
}

// Convenience alias kept for backwards compatibility with existing imports.
export const initializePinecone = getPineconeClient;

// ─── Typed return shapes ──────────────────────────────────────────────────────

export interface UpsertResult {
  success: boolean;
  upserted: number;
  skipped: number;    // Records skipped because their ID already exists in Pinecone
}

// ─── Core helpers ─────────────────────────────────────────────────────────────

/**
 * Upserts vector records into a Pinecone index namespace.
 *
 * Dedup logic (optimization #6):
 *   1. Fetch the IDs of all supplied records that already exist in the index.
 *   2. Filter them out before calling upsert.
 *   3. Returns skipped count for display in ApiUsageStats.
 *
 * @param skipDedup - Set to true to bypass the dedup fetch (e.g., explicit overwrite).
 */
export async function upsertVectors(
  indexName: string,
  namespace: string,
  records: PineconeRecord<RecordMetadata>[],
  skipDedup = false
): Promise<UpsertResult> {
  const client = getPineconeClient();
  const index = client.index(indexName);

  return withRetry(async () => {
    let toUpsert = records;
    let skipped = 0;

    if (!skipDedup && records.length > 0) {
      // Fetch which IDs already exist using a fetch call (no quota cost)
      const ids = records.map((r) => r.id);
      const fetchResult = await index.namespace(namespace).fetch(ids);
      const existingIds = new Set(Object.keys(fetchResult.records ?? {}));

      toUpsert = records.filter((r) => !existingIds.has(r.id));
      skipped = records.length - toUpsert.length;
    }

    if (toUpsert.length > 0) {
      await index.namespace(namespace).upsert(toUpsert);
    }

    return { success: true, upserted: toUpsert.length, skipped };
  });
}

/**
 * Deletes specific vectors by ID within a Pinecone namespace.
 */
export async function deleteVectors(
  indexName: string,
  namespace: string,
  ids: string[]
): Promise<{ success: boolean }> {
  const client = getPineconeClient();
  const index = client.index(indexName);

  return withRetry(async () => {
    await index.namespace(namespace).deleteMany(ids);
    return { success: true };
  });
}

/**
 * Queries Pinecone for the Top-K most similar vectors to a query embedding.
 * Supports metadata filtering for userId, docId, and namespace isolation.
 */
export async function queryVectors(
  indexName: string,
  namespace: string,
  queryVector: number[],
  topK: number,
  filter?: Record<string, any>
): Promise<QueryResponse<RecordMetadata>> {
  const client = getPineconeClient();
  const index = client.index(indexName);

  return withRetry(async () => {
    return index.namespace(namespace).query({
      vector: queryVector,
      topK,
      filter,
      includeMetadata: true,
    });
  });
}

/**
 * Verifies namespace availability.
 * Namespaces in Pinecone are created dynamically on first upsert,
 * so this simply checks connectivity / index reachability.
 */
export async function createNamespace(
  indexName: string,
  namespace: string
): Promise<{ success: boolean; namespace: string }> {
  const client = getPineconeClient();
  const index = client.index(indexName);

  return withRetry(async () => {
    await index.describeIndexStats();
    console.log(`[Pinecone] Namespace '${namespace}' ready in index '${indexName}'.`);
    return { success: true, namespace };
  });
}

/**
 * Deletes an entire namespace and all associated vector records.
 */
export async function deleteNamespace(
  indexName: string,
  namespace: string
): Promise<{ success: boolean }> {
  const client = getPineconeClient();
  const index = client.index(indexName);

  return withRetry(async () => {
    await index.namespace(namespace).deleteAll();
    console.log(`[Pinecone] Namespace '${namespace}' deleted from index '${indexName}'.`);
    return { success: true };
  });
}
