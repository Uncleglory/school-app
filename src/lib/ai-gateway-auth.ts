import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";

export async function requireAiAdmin() {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return {
      response: NextResponse.json({ error: "Please sign in first." }, { status: 401 }),
    };
  }

  // Re-read the role and active status so a stale login token cannot retain access.
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, isActive: true },
  });

  if (!user || !user.isActive) {
    return {
      response: NextResponse.json({ error: "This account is not active." }, { status: 403 }),
    };
  }
  if (user.role !== "ADMIN") {
    return {
      response: NextResponse.json({ error: "Only a school administrator can use AI gateway settings." }, { status: 403 }),
    };
  }

  return { user };
}
