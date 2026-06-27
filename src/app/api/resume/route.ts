import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ragGraph } from "@/lib/agent/ragGraph";
import { GraphStateSchema, GraphState } from "@/lib/agent/state";

const ResumeRequestSchema = z.object({
  state: GraphStateSchema,
  chunkSizeOverride: z.number().optional(),
  topKOverride: z.number().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = ResumeRequestSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid resume payload", details: result.error.format() },
        { status: 400 }
      );
    }

    const { state, chunkSizeOverride, topKOverride } = result.data;

    // Build the resumed state
    const resumedState: GraphState = {
      ...state,
      // Apply manual parameter overrides if requested by student UI
      chunkSize: chunkSizeOverride !== undefined ? chunkSizeOverride : state.chunkSize,
      topK: topKOverride !== undefined ? topKOverride : state.topK,
      // Transition out of the inspection state to allow progress
      currentStep: "supervisor",
      executionHistory: [
        ...state.executionHistory,
        {
          agentName: "client",
          timestamp: new Date().toISOString(),
          status: "success",
          message: `Resuming execution. Overrides: chunkSize=${chunkSizeOverride ?? state.chunkSize}, topK=${topKOverride ?? state.topK}`,
        },
      ],
      errors: [],
    };

    // Invoke the graph to continue from the supervisor
    const outputState = await ragGraph.invoke(resumedState);

    return NextResponse.json(outputState);
  } catch (error: any) {
    console.error("Resume API error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", message: error.message },
      { status: 500 }
    );
  }
}
