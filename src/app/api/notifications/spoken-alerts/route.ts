import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const sinceRaw = url.searchParams.get("since");
  const since = sinceRaw ? new Date(sinceRaw) : new Date();
  if (Number.isNaN(since.getTime())) {
    return NextResponse.json({ error: "Invalid notification cursor" }, { status: 400 });
  }

  const items = await db.notification.findMany({
    where: {
      userId: session.user.id,
      createdAt: { gt: since },
      OR: [
        { type: "ABSENCE_ALERT" },
        { type: "STAFF_ABSENCE_ALERT" },
        { type: "GENERAL", title: { startsWith: "[ANNOUNCEMENT]" } },
        { type: "GENERAL", title: { startsWith: "[EMERGENCY]" } },
      ],
    },
    orderBy: { createdAt: "asc" },
    take: 20,
    select: { id: true, type: true, title: true, message: true, createdAt: true },
  });

  return NextResponse.json({
    notifications: items.map((item) => ({
      ...item,
      createdAt: item.createdAt.toISOString(),
    })),
  }, { headers: { "Cache-Control": "no-store, private" } });
}
