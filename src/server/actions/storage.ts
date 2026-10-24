"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { del, list } from "@vercel/blob";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user || session.user.role !== "ADMIN") throw new Error("Only the proprietor can manage storage");
  return session;
}

function pathOf(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  } catch {
    return null;
  }
}

/** Every file the app still points to, by where in the app it is used. */
async function loadReferences() {
  const [photos, library, materials, logo, avatars, covers] = await Promise.all([
    db.student.findMany({ where: { photoUrl: { not: null } }, select: { photoUrl: true } }),
    db.libraryItem.findMany({ select: { url: true } }),
    db.teachingMaterial.findMany({ select: { fileUrl: true } }),
    db.schoolSettings.findMany({ select: { logoUrl: true } }),
    db.user.findMany({ where: { avatarUrl: { not: null } }, select: { avatarUrl: true } }),
    db.book.findMany({ where: { coverUrl: { not: null } }, select: { coverUrl: true } }),
  ]);
  const map = new Map<string, string>();
  const add = (u: string | null | undefined, label: string) => {
    const p = pathOf(u);
    if (p) map.set(p, label);
  };
  photos.forEach((r) => add(r.photoUrl, "Student photo"));
  library.forEach((r) => add(r.url, "Learning Library"));
  materials.forEach((r) => add(r.fileUrl, "Teaching material"));
  logo.forEach((r) => add(r.logoUrl, "School logo"));
  avatars.forEach((r) => add(r.avatarUrl, "Profile picture"));
  covers.forEach((r) => add(r.coverUrl, "Book cover"));
  return map;
}

export type StorageFile = { url: string; pathname: string; size: number; uploadedAt: string; usedBy: string | null };

export async function getStorageReport() {
  await requireAdmin();
  if (!process.env.BLOB_READ_WRITE_TOKEN) throw new Error("File storage is not connected (BLOB_READ_WRITE_TOKEN missing)");

  const refs = await loadReferences();
  const files: StorageFile[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await list({ cursor, limit: 1000 });
    for (const b of page.blobs) {
      files.push({
        url: b.url,
        pathname: b.pathname,
        size: b.size,
        uploadedAt: b.uploadedAt.toISOString(),
        usedBy: refs.get(b.pathname) ?? null,
      });
    }
    if (!page.hasMore) break;
    cursor = page.cursor;
  }

  const total = files.reduce((a, f) => a + f.size, 0);
  const byKind = new Map<string, { count: number; size: number }>();
  for (const f of files) {
    const k = f.usedBy ?? "Not used by anything";
    const cur = byKind.get(k) ?? { count: 0, size: 0 };
    cur.count++;
    cur.size += f.size;
    byKind.set(k, cur);
  }
  const unused = files.filter((f) => !f.usedBy);
  return {
    total,
    count: files.length,
    byKind: Array.from(byKind.entries())
      .map(([kind, v]) => ({ kind, ...v }))
      .sort((a, b) => b.size - a.size),
    biggest: [...files].sort((a, b) => b.size - a.size).slice(0, 40),
    unusedCount: unused.length,
    unusedSize: unused.reduce((a, f) => a + f.size, 0),
  };
}

/** Deletes files that nothing in the app uses. The check is repeated here, so a file that is in use is never deleted. */
export async function deleteUnusedFiles() {
  await requireAdmin();
  const refs = await loadReferences();
  const targets: string[] = [];
  let freed = 0;
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const page = await list({ cursor, limit: 1000 });
    for (const b of page.blobs) {
      // Files from the last day are left alone: they may be uploaded but not saved to a record yet.
      const fresh = Date.now() - b.uploadedAt.getTime() < 24 * 3600 * 1000;
      if (!refs.has(b.pathname) && !fresh) {
        targets.push(b.url);
        freed += b.size;
      }
    }
    if (!page.hasMore) break;
    cursor = page.cursor;
  }
  for (let i = 0; i < targets.length; i += 100) await del(targets.slice(i, i + 100));
  return { deleted: targets.length, freed };
}
