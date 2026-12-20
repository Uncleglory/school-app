import { gunzipSync } from "node:zlib";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { db } from "@/lib/db";

type ImportNote = { id: string; content: string };

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") {
    return NextResponse.json({ error: "Administrator access is required." }, { status: 403 });
  }

  const chunks = await db.$queryRaw<Array<{ payload: string }>>`
    SELECT "payload" FROM "ENoteImportPayloadChunk" ORDER BY "chunkIndex" ASC
  `;
  if (!chunks.length) {
    return NextResponse.json({ error: "The private Second Term note import has not been staged yet." }, { status: 409 });
  }

  let notes: ImportNote[];
  try {
    const compressed = chunks.map((chunk) => chunk.payload).join("");
    notes = JSON.parse(gunzipSync(Buffer.from(compressed, "base64")).toString("utf8")) as ImportNote[];
    if (!Array.isArray(notes) || notes.some((note) => !note.id || !note.content)) {
      throw new Error("Invalid import manifest");
    }
  } catch {
    return NextResponse.json({ error: "The staged e-note import data could not be read." }, { status: 500 });
  }

  const updated = await db.$transaction(async (tx) => {
    let count = 0;
    for (const note of notes) {
      const result = await tx.teachingMaterial.updateMany({
        where: { id: note.id, type: "NOTE", OR: [{ content: null }, { content: "" }] },
        data: { content: note.content },
      });
      count += result.count;
    }
    return count;
  }, { maxWait: 10000, timeout: 60000 });

  const loaded = await db.teachingMaterial.count({
    where: { id: { in: notes.map((note) => note.id) }, type: "NOTE", content: { not: null } },
  });
  const unresolved = await db.teachingMaterial.count({
    where: { type: "NOTE", title: { contains: "Second Term 2026/2027" }, OR: [{ content: null }, { content: "" }] },
  });

  return NextResponse.json({
    updated,
    loaded,
    importable: notes.length,
    unresolved,
    term: "Second Term 2026/2027",
    visibilityChanged: false,
    driveSourcesChanged: false,
  });
}
