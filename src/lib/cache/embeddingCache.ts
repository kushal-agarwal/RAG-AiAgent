import { createHash } from "crypto";

/**
 * Represents a single cached embedding entry.
 * Stored per-chunk so we can perform surgical re-embedding on changed chunks only.
 */
interface ChunkCacheEntry {
  chunkHash: string;      // SHA-256 of the chunk text
  embedding: number[];    // The stored embedding vector
  vectorId: string;       // The Pinecone vector ID for dedup checking
  cachedAt: number;       // Unix timestamp (ms) for optional TTL enforcement
}

/**
 * The top-level cache keyed by document SHA-256 hash.
 * Maps documentHash -> array of per-chunk entries (one per chunk index).
 */
interface DocumentCacheEntry {
  documentHash: string;         // SHA-256 of the full raw text
  chunks: string[];             // The chunks produced for this document
  chunkEntries: ChunkCacheEntry[];
  createdAt: number;
}

/**
 * In-memory embedding cache.
 * Survives the lifetime of the Next.js server process.
 * On serverless cold starts this will be empty, which is acceptable —
 * students will see the full API call count in that case.
 *
 * Key: SHA-256 hash of rawText (full document)
 */
const documentCache = new Map<string, DocumentCacheEntry>();

/**
 * Computes a SHA-256 hex digest of any string.
 */
export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

/**
 * Looks up a cached document by its raw-text SHA-256 hash.
 * Returns null if no cache entry exists.
 */
export function getCachedDocument(rawText: string): DocumentCacheEntry | null {
  const docHash = sha256(rawText);
  return documentCache.get(docHash) ?? null;
}

/**
 * Stores a new document cache entry after successful ingestion.
 */
export function setCachedDocument(
  rawText: string,
  chunks: string[],
  embeddings: number[][],
  vectorIds: string[]
): DocumentCacheEntry {
  const documentHash = sha256(rawText);

  const chunkEntries: ChunkCacheEntry[] = chunks.map((chunk, i) => ({
    chunkHash: sha256(chunk),
    embedding: embeddings[i],
    vectorId: vectorIds[i],
    cachedAt: Date.now(),
  }));

  const entry: DocumentCacheEntry = {
    documentHash,
    chunks,
    chunkEntries,
    createdAt: Date.now(),
  };

  documentCache.set(documentHash, entry);
  return entry;
}

/**
 * Performs a chunk-level diff between cached chunks and a newly split chunk array.
 *
 * Returns:
 *  - `cachedEmbeddings`: array aligned to newChunks; null means "must re-embed this chunk"
 *  - `newChunkIndices`: indices in newChunks that have no cached embedding
 *  - `cacheHits`: count of chunks that were served from cache
 *  - `existingVectorIds`: vector IDs for already-cached chunks (used for dedup)
 */
export function diffChunks(
  cached: DocumentCacheEntry,
  newChunks: string[]
): {
  cachedEmbeddings: (number[] | null)[];
  newChunkIndices: number[];
  cacheHits: number;
  existingVectorIds: string[];
} {
  // Build a lookup: chunkHash -> ChunkCacheEntry
  const hashToEntry = new Map<string, ChunkCacheEntry>();
  for (const entry of cached.chunkEntries) {
    hashToEntry.set(entry.chunkHash, entry);
  }

  const cachedEmbeddings: (number[] | null)[] = [];
  const newChunkIndices: number[] = [];
  const existingVectorIds: string[] = [];
  let cacheHits = 0;

  for (let i = 0; i < newChunks.length; i++) {
    const h = sha256(newChunks[i]);
    const entry = hashToEntry.get(h);
    if (entry) {
      cachedEmbeddings.push(entry.embedding);
      existingVectorIds.push(entry.vectorId);
      cacheHits++;
    } else {
      cachedEmbeddings.push(null);
      newChunkIndices.push(i);
    }
  }

  return { cachedEmbeddings, newChunkIndices, cacheHits, existingVectorIds };
}

/**
 * Updates the cache entry for a document that has partially changed chunks.
 * Merges freshly computed embeddings with cached ones.
 */
export function updateCachedDocument(
  rawText: string,
  chunks: string[],
  allEmbeddings: number[][],
  vectorIds: string[]
): void {
  const documentHash = sha256(rawText);

  const chunkEntries: ChunkCacheEntry[] = chunks.map((chunk, i) => ({
    chunkHash: sha256(chunk),
    embedding: allEmbeddings[i],
    vectorId: vectorIds[i],
    cachedAt: Date.now(),
  }));

  documentCache.set(documentHash, {
    documentHash,
    chunks,
    chunkEntries,
    createdAt: Date.now(),
  });
}

/**
 * Returns current cache size for diagnostics.
 */
export function getCacheSize(): number {
  return documentCache.size;
}

/**
 * Clears the entire in-memory embedding cache.
 * Useful for testing or forced re-ingestion.
 */
export function clearCache(): void {
  documentCache.clear();
}
