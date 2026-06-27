import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") || "anonymous-student";

    // Query historical runs from SQLite database using Prisma
    const runs = await db.run.findMany({
      where: {
        userId,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    // Format runs to match expected History items
    const formattedRuns = runs.map((run) => ({
      id: run.id,
      query: run.query,
      answer: run.answer,
      history: JSON.parse(run.history),
      createdAt: run.createdAt.toISOString(),
    }));

    return NextResponse.json({ runs: formattedRuns });
  } catch (error: any) {
    console.error("History API error:", error);
    // If table not initialized yet, return empty list gracefully
    return NextResponse.json({ runs: [] });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { userId, query, answer, history } = body;

    if (!userId || !query) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    const savedRun = await db.run.create({
      data: {
        userId,
        query,
        answer,
        history: JSON.stringify(history),
      },
    });

    return NextResponse.json({ success: true, runId: savedRun.id });
  } catch (error: any) {
    console.error("Save history error:", error);
    return NextResponse.json({ error: "Could not save history record" }, { status: 500 });
  }
}
