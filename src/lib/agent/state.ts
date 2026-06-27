/**
 * Represents the document uploaded by the student.
 * Must be serializable for frontend visualization and history tracking.
 */
export interface UploadedDocument {
  name: string;
  size: number;
  type: string;
  lastModified: number;
}

/**
 * Represents a single step in the multi-agent execution history.
 */
export interface ExecutionStep {
  agentName: string;
  timestamp: string; // ISO String
  status: 'pending' | 'success' | 'failed';
  message: string;
}

/**
 * API usage counters for educational visualization.
 * Tracks every Gemini and Pinecone call to teach students about cost/quota awareness.
 * All fields are strictly serializable numbers.
 */
export interface ApiUsageStats {
  // Gemini Embedding API
  embeddingRequestsSent: number;      // Total batched embedding API calls made
  totalChunksEmbedded: number;        // Total individual chunks embedded across all batches
  embeddingCacheHits: number;         // Chunks served from SHA-256 hash cache (saved API calls)
  embeddingCacheMisses: number;       // Chunks that required fresh embedding from Gemini

  // Gemini Generation API
  generationRequestsSent: number;     // Total generation (chat completion) calls made
  generationTokensUsed: number;       // Cumulative token count for all generation requests

  // Pinecone API
  pineconeUpsertCalls: number;        // Total Pinecone upsert operations performed
  pineconeDuplicatesSkipped: number;  // Records skipped because they already exist in the index
  pineconeQueryCalls: number;         // Total Pinecone similarity query calls performed

  // Retry tracking (exponential backoff)
  retriesTotal: number;               // Total retry attempts across all operations
}

/**
 * Strongly typed state structure for the LangGraph RAG Lab workflow.
 * All fields are strictly serializable to allow exposing intermediate states
 * to the client-side interactive visualization components.
 */
export interface GraphState {
  // --- Ingestion Stage State ---
  uploadedDocument: UploadedDocument | null;
  rawText: string;
  cleanText: string;
  chunks: string[];
  embeddings: number[][]; // Embedding vectors for each chunk
  vectorIds: string[];    // Generated IDs in the vector database

  // --- Retrieval Stage State ---
  query: string;
  retrievedChunks: string[];
  similarityScores: number[];

  // --- Generation Stage State ---
  constructedPrompt: string;
  generatedAnswer: string;

  // --- Settings & Parameters ---
  chunkSize: number;
  topK: number;
  metadata: Record<string, string | number | boolean>;

  // --- Execution & Flow Control State ---
  currentStep: 'idle' | 'supervisor' | 'ingestion' | 'retrieval' | 'generation' | 'inspection' | 'completed';
  executionHistory: ExecutionStep[];
  errors: string[];

  // --- API Usage Statistics (for educational visualization) ---
  apiUsage: ApiUsageStats;
}

import { z } from "zod";

export const UploadedDocumentSchema = z.object({
  name: z.string(),
  size: z.number(),
  type: z.string(),
  lastModified: z.number(),
});

export const ExecutionStepSchema = z.object({
  agentName: z.string(),
  timestamp: z.string(),
  status: z.enum(["pending", "success", "failed"]),
  message: z.string(),
});

export const ApiUsageStatsSchema = z.object({
  embeddingRequestsSent: z.number(),
  totalChunksEmbedded: z.number(),
  embeddingCacheHits: z.number(),
  embeddingCacheMisses: z.number(),
  generationRequestsSent: z.number(),
  generationTokensUsed: z.number(),
  pineconeUpsertCalls: z.number(),
  pineconeDuplicatesSkipped: z.number(),
  pineconeQueryCalls: z.number(),
  retriesTotal: z.number(),
});

export const GraphStateSchema = z.object({
  uploadedDocument: UploadedDocumentSchema.nullable(),
  rawText: z.string(),
  cleanText: z.string(),
  chunks: z.array(z.string()),
  embeddings: z.array(z.array(z.number())),
  vectorIds: z.array(z.string()),
  query: z.string(),
  retrievedChunks: z.array(z.string()),
  similarityScores: z.array(z.number()),
  constructedPrompt: z.string(),
  generatedAnswer: z.string(),
  metadata: z.record(z.union([z.string(), z.number(), z.boolean()])),
  chunkSize: z.number(),
  topK: z.number(),
  currentStep: z.enum(["idle", "supervisor", "ingestion", "retrieval", "generation", "inspection", "completed"]),
  executionHistory: z.array(ExecutionStepSchema),
  errors: z.array(z.string()),
  apiUsage: ApiUsageStatsSchema,
});

/**
 * Returns a zeroed-out ApiUsageStats object.
 * Use this to initialise GraphState in API routes.
 */
export function createEmptyApiUsage(): ApiUsageStats {
  return {
    embeddingRequestsSent: 0,
    totalChunksEmbedded: 0,
    embeddingCacheHits: 0,
    embeddingCacheMisses: 0,
    generationRequestsSent: 0,
    generationTokensUsed: 0,
    pineconeUpsertCalls: 0,
    pineconeDuplicatesSkipped: 0,
    pineconeQueryCalls: 0,
    retriesTotal: 0,
  };
}
