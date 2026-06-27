import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { GraphState, UploadedDocumentSchema, createEmptyApiUsage } from "@/lib/agent/state";

const UploadRequestSchema = z.object({
  document: UploadedDocumentSchema,
  rawText: z.string(),
  chunkSize: z.number().optional().default(500),
  topK: z.number().optional().default(3),
  userId: z.string().optional().default("anonymous-student"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const result = UploadRequestSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Invalid upload payload", details: result.error.format() },
        { status: 400 }
      );
    }

    const { document, rawText, chunkSize, topK, userId } = result.data;

    // Create the initial GraphState object
    const initialState: GraphState = {
      uploadedDocument: document,
      rawText,
      cleanText: "",
      chunks: [],
      embeddings: [],
      vectorIds: [],
      query: "",
      retrievedChunks: [],
      similarityScores: [],
      constructedPrompt: "",
      generatedAnswer: "",
      metadata: {
        userId,
        namespace: `user-${userId}`,
        docId: document.name,
      },
      chunkSize,
      topK,
      currentStep: "idle",
      executionHistory: [
        {
          agentName: "client",
          timestamp: new Date().toISOString(),
          status: "success",
          message: `Document '${document.name}' successfully parsed and uploaded to workspace.`,
        },
      ],
      errors: [],
      apiUsage: createEmptyApiUsage(),
    };

    return NextResponse.json(initialState);
  } catch (error: any) {
    console.error("Upload API error:", error);
    return NextResponse.json(
      { error: "Internal Server Error", message: error.message },
      { status: 500 }
    );
  }
}
