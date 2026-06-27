import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId") || "anonymous-student";

    // Query user profile
    const user = await db.user.findFirst({
      where: {
        id: userId,
      },
    });

    if (!user) {
      // Default fallback profile for workspace
      return NextResponse.json({
        id: userId,
        name: "RAG Student",
        email: "student@raglab.edu",
        role: "Student",
        joinedAt: new Date().toISOString(),
      });
    }

    return NextResponse.json({
      id: user.id,
      name: user.name || "Student",
      email: user.email,
      role: "Student",
      joinedAt: user.createdAt.toISOString(),
    });
  } catch (error: any) {
    return NextResponse.json({
      id: "anonymous-student",
      name: "RAG Student",
      email: "student@raglab.edu",
      role: "Student",
      joinedAt: new Date().toISOString(),
    });
  }
}
