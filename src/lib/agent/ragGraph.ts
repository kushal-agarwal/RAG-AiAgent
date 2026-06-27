import { StateGraph, END } from "@langchain/langgraph";
import { GraphState, UploadedDocument, ExecutionStep, ApiUsageStats, createEmptyApiUsage } from "./state";
import { supervisorNode, determineNextStep } from "./supervisor";
import { ingestionAgent } from "./ingestionAgent";
import { retrievalAgent } from "./retrievalAgent";
import { generationAgent } from "./generationAgent";
import { inspectionNode } from "./inspectionNode";

// Define the channel schema with typed reducer functions
const stateChannels = {
  uploadedDocument: {
    reducer: (x: UploadedDocument | null, y: UploadedDocument | null) => y ?? x,
    default: () => null as UploadedDocument | null,
  },
  rawText: {
    reducer: (x: string, y: string) => y ?? x,
    default: () => "",
  },
  cleanText: {
    reducer: (x: string, y: string) => y ?? x,
    default: () => "",
  },
  chunks: {
    reducer: (x: string[], y: string[]) => y ?? x,
    default: () => [] as string[],
  },
  embeddings: {
    reducer: (x: number[][], y: number[][]) => y ?? x,
    default: () => [] as number[][],
  },
  vectorIds: {
    reducer: (x: string[], y: string[]) => y ?? x,
    default: () => [] as string[],
  },
  query: {
    reducer: (x: string, y: string) => y ?? x,
    default: () => "",
  },
  retrievedChunks: {
    reducer: (x: string[], y: string[]) => y ?? x,
    default: () => [] as string[],
  },
  similarityScores: {
    reducer: (x: number[], y: number[]) => y ?? x,
    default: () => [] as number[],
  },
  constructedPrompt: {
    reducer: (x: string, y: string) => y ?? x,
    default: () => "",
  },
  generatedAnswer: {
    reducer: (x: string, y: string) => y ?? x,
    default: () => "",
  },
  metadata: {
    reducer: (x: Record<string, string | number | boolean>, y: Record<string, string | number | boolean>) => ({ ...x, ...y }),
    default: () => ({}) as Record<string, string | number | boolean>,
  },
  chunkSize: {
    reducer: (x: number, y: number) => y ?? x,
    default: () => 500,
  },
  topK: {
    reducer: (x: number, y: number) => y ?? x,
    default: () => 3,
  },
  currentStep: {
    reducer: (x: GraphState["currentStep"], y: GraphState["currentStep"]) => y ?? x,
    default: () => "idle" as GraphState["currentStep"],
  },
  executionHistory: {
    reducer: (x: ExecutionStep[], y: ExecutionStep[]) => [...x, ...y],
    default: () => [] as ExecutionStep[],
  },
  errors: {
    reducer: (x: string[], y: string[]) => [...x, ...y],
    default: () => [] as string[],
  },
  // Accumulate API usage counters across all agent transitions
  apiUsage: {
    reducer: (x: ApiUsageStats, y: ApiUsageStats) => ({
      embeddingRequestsSent:     (x.embeddingRequestsSent     ?? 0) + (y?.embeddingRequestsSent     ?? 0),
      totalChunksEmbedded:       (x.totalChunksEmbedded       ?? 0) + (y?.totalChunksEmbedded       ?? 0),
      embeddingCacheHits:        (x.embeddingCacheHits        ?? 0) + (y?.embeddingCacheHits        ?? 0),
      embeddingCacheMisses:      (x.embeddingCacheMisses      ?? 0) + (y?.embeddingCacheMisses      ?? 0),
      generationRequestsSent:    (x.generationRequestsSent    ?? 0) + (y?.generationRequestsSent    ?? 0),
      generationTokensUsed:      (x.generationTokensUsed      ?? 0) + (y?.generationTokensUsed      ?? 0),
      pineconeUpsertCalls:       (x.pineconeUpsertCalls       ?? 0) + (y?.pineconeUpsertCalls       ?? 0),
      pineconeDuplicatesSkipped: (x.pineconeDuplicatesSkipped ?? 0) + (y?.pineconeDuplicatesSkipped ?? 0),
      pineconeQueryCalls:        (x.pineconeQueryCalls        ?? 0) + (y?.pineconeQueryCalls        ?? 0),
      retriesTotal:              (x.retriesTotal              ?? 0) + (y?.retriesTotal              ?? 0),
    }),
    default: () => createEmptyApiUsage(),
  },
};

/**
 * Routing logic for the supervisorAgent.
 * Redirects execution to the next node name depending on current state values.
 */
function routeNext(state: GraphState): "ingestion" | "retrieval" | "generation" | "inspection" | "wait" | "end" {
  if (state.errors && state.errors.length > 0) {
    return "end";
  }

  const nextStep = determineNextStep(state);
  switch (nextStep) {
    case "ingestionAgent":
      return "ingestion";
    case "retrievalAgent":
      return "retrieval";
    case "generationAgent":
      return "generation";
    case "inspectionNode":
      return "inspection";
    case "wait":
      return "wait";
    case "completed":
    default:
      return "end";
  }
}

// Map transition keys to target nodes or wait behaviors
const routingMap = {
  ingestion: "ingestionAgent",
  retrieval: "retrievalAgent",
  generation: "generationAgent",
  inspection: "inspectionNode",
  wait: END, // Stop/Wait for new user interaction inputs
  end: END,
};

// Build the LangGraph workflow structure
const workflow = new StateGraph<GraphState>({
  channels: stateChannels,
})
  // Add Agent Nodes
  .addNode("supervisorAgent", supervisorNode as any)
  .addNode("ingestionAgent", ingestionAgent as any)
  .addNode("retrievalAgent", retrievalAgent as any)
  .addNode("generationAgent", generationAgent as any)
  .addNode("inspectionNode", inspectionNode as any)

  // Configure Entry Point
  .addEdge("__start__", "supervisorAgent")

  // Supervisor determines next node conditionally based on state properties
  .addConditionalEdges("supervisorAgent", routeNext, routingMap as any)

  // Every executing agent goes to the Inspection Node first to expose intermediate states
  .addEdge("ingestionAgent", "inspectionNode")
  .addEdge("retrievalAgent", "inspectionNode")
  .addEdge("generationAgent", "inspectionNode")

  // Inspection node returns flow back to Supervisor to decide next steps or termination
  .addEdge("inspectionNode", "supervisorAgent");

// Compile and export the graph
export const ragGraph = workflow.compile();
