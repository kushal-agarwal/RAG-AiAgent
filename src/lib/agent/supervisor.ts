import { GraphState, ExecutionStep } from "./state";

/**
 * Deterministically decides the next agent node based on the current GraphState.
 * Prevents unnecessary LLM calls and Gemini API rate limits.
 * 
 * @param state The current execution GraphState
 * @returns The string name of the next node to execute ('ingestionAgent' | 'retrievalAgent' | 'generationAgent' | 'inspectionNode' | 'wait' | 'completed')
 */
export function determineNextStep(state: GraphState): "ingestionAgent" | "retrievalAgent" | "generationAgent" | "inspectionNode" | "wait" | "completed" {
  // 1. If no document exists -> wait for upload
  if (!state.uploadedDocument) {
    return "wait";
  }

  // 2. If document exists but has not been split/chunked or embedded
  if (state.chunks.length === 0 || state.embeddings.length === 0) {
    return "ingestionAgent";
  }

  // 3. If vectors exist but no user query has been submitted yet -> wait for student input
  if (state.vectorIds.length > 0 && !state.query) {
    return "wait";
  }

  // 4. If query exists but no similarity chunks have been retrieved yet
  if (state.query && state.retrievedChunks.length === 0) {
    return "retrievalAgent";
  }

  // 5. If retrieved context exists but no answer has been generated yet
  if (state.retrievedChunks.length > 0 && !state.generatedAnswer) {
    return "generationAgent";
  }

  // 6. If generation is completed
  if (state.generatedAnswer) {
    return "inspectionNode";
  }

  return "completed";
}

/**
 * The LangGraph node wrapper for the supervisor.
 * Sets the next step in the state and appends to execution history.
 */
export async function supervisorNode(state: GraphState): Promise<Partial<GraphState>> {
  const nextNode = determineNextStep(state);
  
  const stepUpdate: ExecutionStep = {
    agentName: "supervisorAgent",
    timestamp: new Date().toISOString(),
    status: "success",
    message: `Supervisor determined next step: ${nextNode}`,
  };

  return {
    currentStep: "supervisor",
    executionHistory: [stepUpdate]
  };
}
