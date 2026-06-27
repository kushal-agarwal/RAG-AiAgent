import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ragGraph } from "@/lib/agent/ragGraph";
import { GraphStateSchema, GraphState } from "@/lib/agent/state";

const RagRequestSchema = z.object({
  state: GraphStateSchema,
  queryOverride: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = RagRequestSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid RAG payload", details: result.error.format() },
        { status: 400 }
      );
    }

    const { state, queryOverride } = result.data;
    
    // Create copy of state to update values
    const inputState: GraphState = {
      ...state,
      // If student submitted a new search query
      query: queryOverride !== undefined ? queryOverride : state.query,
      // Reset errors before running the next step
      errors: [],
    };

    // Run the LangGraph execution flow
    const outputState = await ragGraph.invoke(inputState);

    return NextResponse.json(outputState);
  } catch (error: any) {
    console.error("RAG API error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", message: error.message },
      { status: 500 }
    );
  }
}
