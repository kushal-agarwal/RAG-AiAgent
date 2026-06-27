import { GraphState, ExecutionStep } from "./state";

/**
 * Inspection Node:
 * Acts as the Human-in-the-Loop breakpoint.
 * 
 * 1. Pauses execution by setting `currentStep` to 'inspection'.
 * 2. Prepares state values to be returned to the frontend.
 * 3. Restores/saves the state configuration variables, allowing student review.
 */
export async function inspectionNode(state: GraphState): Promise<Partial<GraphState>> {
  // Check if we need to log an inspection checkpoint
  const stepUpdate: ExecutionStep = {
    agentName: "inspectionNode",
    timestamp: new Date().toISOString(),
    status: "success",
    message: "Workflow paused at inspection stage. Awaiting student verification or parameter adjustments.",
  };

  // Log debugging check in server console
  console.log(`[RAG Lab Inspection Node] Executed. Parameters: chunkSize=${state.chunkSize}, topK=${state.topK}`);

  return {
    currentStep: "inspection",
    executionHistory: [stepUpdate],
  };
}
