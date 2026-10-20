"use server";

import { auth } from "@/auth";
import { db } from "@/lib/db";
import { LibraryItemType } from "@prisma/client";
import { revalidatePath } from "next/cache";

const ITEM_TYPES = Object.values(LibraryItemType);
const PAGE_SIZE = 25;

type LibraryCategory = "video" | "ebook" | "textbook" | "other";

function categoryOf(item: { type: LibraryItemType; url: string }): LibraryCategory {
  if (item.type === "VIDEO") return "video";
  if (item.type === "TEXTBOOK") return "textbook";
  let path = "";
  try { path = new URL(item.url).pathname.toLowerCase(); } catch {}
  if (
    item.type === "NOTES" ||
    item.type === "STORYBOOK" ||
    /\.(pdf|epub|mobi|azw|azw3)$/.test(path)
  ) return "ebook";
  return "other";
}

function cleanUrl(value: string) {
  const trimmed = value.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Please enter a full web address starting with https://");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http or https links are allowed");
  }
  return parsed.toString();
}

function requireAdmin(role?: string) {
  if (role !== "ADMIN") throw new Error("Only the school admin can manage library materials");
}

const includeLibraryRelations = {
  class: { select: { id: true, name: true } },
  subject: { select: { id: true, name: true } },
  addedBy: { select: { firstName: true, lastName: true } },
};

export async function getLearningLibrary() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const [items, student] = await Promise.all([
    db.libraryItem.findMany({
      include: includeLibraryRelations,
      orderBy: [{ topic: "asc" }, { createdAt: "desc" }],
    }),
    session.user.role === "STUDENT"
      ? db.student.findUnique({
          where: { userId: session.user.id },
          select: { class: { select: { name: true } } },
        })
      : Promise.resolve(null),
  ]);

  // All authenticated school users may read the complete library. Mutations
  // are separately restricted to ADMIN below.
  return { items, studentClass: student?.class?.name ?? null };
}

export async function getLearningLibraryClasses() {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  return db.class.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

export async function getLearningLibraryBrowseData(input: {
  classId?: string;
  category?: LibraryCategory | "";
  offset?: number;
}) {
  const { items, studentClass } = await getLearningLibrary();
  const offset = Math.max(0, Math.floor(input.offset ?? 0));
  const classItems = items.filter((item) =>
    !input.classId || item.classId === input.classId || item.classId === null
  );

  const classCounts: Record<string, number> = {};
  const classes = await getLearningLibraryClasses();
  for (const schoolClass of classes) {
    classCounts[schoolClass.id] = items.filter(
      (item) => item.classId === schoolClass.id || item.classId === null
    ).length;
  }

  const categoryCounts: Record<LibraryCategory, number> = {
    video: 0, ebook: 0, textbook: 0, other: 0,
  };
  for (const item of classItems) categoryCounts[categoryOf(item)] += 1;

  const filtered = input.category
    ? classItems.filter((item) => categoryOf(item) === input.category)
    : classItems;

  const topicSuggestions = Array.from(
    new Set(items.map((item) => item.topic).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  return {
    items: filtered.slice(offset, offset + PAGE_SIZE),
    filteredTotal: filtered.length,
    hasMore: offset + PAGE_SIZE < filtered.length,
    totalItems: items.length,
    classCounts,
    categoryCounts,
    topicSuggestions,
    studentClass,
  };
}

export async function searchLearningLibrary(input: {
  query: string;
  classId?: string;
  category?: LibraryCategory | "";
  offset?: number;
}) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");

  const query = input.query.trim().slice(0, 120).toLowerCase();
  const offset = Math.max(0, Math.floor(input.offset ?? 0));
  if (!query) return { items: [], total: 0, hasMore: false };

  const { items } = await getLearningLibrary();
  const matches = items.filter((item) => {
    if (input.classId && item.classId !== input.classId && item.classId !== null) return false;
    if (input.category && categoryOf(item) !== input.category) return false;
    const haystack = [
      item.title, item.topic, item.description ?? "", item.sourceName ?? "",
      item.subject?.name ?? "General", item.class?.name ?? "All classes",
    ].join(" ").toLowerCase();
    return haystack.includes(query);
  });

  return {
    items: matches.slice(offset, offset + PAGE_SIZE),
    total: matches.length,
    hasMore: offset + PAGE_SIZE < matches.length,
  };
}

type LibraryItemInput = {
  title: string;
  description?: string;
  type: LibraryItemType;
  topic: string;
  sourceName?: string;
  url: string;
  classId?: string;
  subjectId?: string;
};

function validateItemInput(data: LibraryItemInput) {
  const title = data.title.trim();
  const topic = data.topic.trim();
  if (!title) throw new Error("Please enter a title");
  if (!topic) throw new Error("Please enter a topic");
  if (!ITEM_TYPES.includes(data.type)) throw new Error("Invalid material type");
  return {
    title,
    topic,
    description: data.description?.trim() || null,
    type: data.type,
    sourceName: data.sourceName?.trim() || null,
    url: cleanUrl(data.url),
    classId: data.classId || null,
    subjectId: data.subjectId || null,
  };
}

export async function createLibraryItem(data: LibraryItemInput) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  requireAdmin(session.user.role);

  const item = await db.libraryItem.create({
    data: { ...validateItemInput(data), addedById: session.user.id },
  });
  revalidatePath("/dashboard/learning-library");
  return item;
}

export async function updateLibraryItem(id: string, data: LibraryItemInput) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  requireAdmin(session.user.role);

  const existing = await db.libraryItem.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new Error("Library material not found");

  const item = await db.libraryItem.update({
    where: { id },
    data: validateItemInput(data),
  });
  revalidatePath("/dashboard/learning-library");
  return item;
}

export async function deleteLibraryItem(id: string) {
  const session = await auth();
  if (!session?.user) throw new Error("Unauthorized");
  requireAdmin(session.user.role);

  const existing = await db.libraryItem.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new Error("Library material not found");

  await db.libraryItem.delete({ where: { id } });
  revalidatePath("/dashboard/learning-library");
}
