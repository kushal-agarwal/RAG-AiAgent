// API Route for running and streaming LangGraph iterations to the dashboard UI
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  return NextResponse.json({ message: "Agent stream route - Stub" });
}
