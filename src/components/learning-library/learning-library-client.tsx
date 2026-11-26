"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import {
  createLibraryItem,
  updateLibraryItem,
  deleteLibraryItem,
  searchLearningLibrary,
  getLearningLibraryBrowseData,
} from "@/server/actions/learning-library";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft, BookOpen, ExternalLink, FileText, Folder, Pencil,
  PlayCircle, Plus, Search, Trash2, LibraryBig, GraduationCap, Layers3,
} from "lucide-react";

type ItemType =
  | "VIDEO" | "AUDIO" | "NOTES" | "TEXTBOOK" | "STORYBOOK"
  | "WORKSHEET" | "QUIZ" | "PICTURE" | "PRACTICAL" | "EXAM_PREP";
type Category = "video" | "ebook" | "textbook" | "other";

type LibraryItem = {
  id: string;
  title: string;
  description: string | null;
  type: ItemType;
  topic: string;
  sourceName: string | null;
  url: string;
  addedById: string;
  classId: string | null;
  subjectId: string | null;
  class: { id: string; name: string } | null;
  subject: { id: string; name: string } | null;
  addedBy: { firstName: string; lastName: string };
};

type BrowseData = {
  items: LibraryItem[];
  filteredTotal: number;
  hasMore: boolean;
  totalItems: number;
  classCounts: Record<string, number>;
  categoryCounts: Record<Category, number>;
  topicSuggestions: string[];
  studentClass: string | null;
};

type FormValues = {
  title: string;
  description: string;
  type: ItemType;
  topic: string;
  sourceName: string;
  url: string;
  classId: string;
  subjectId: string;
};

const TYPES: { value: ItemType; label: string }[] = [
  { value: "VIDEO", label: "Video" },
  { value: "NOTES", label: "E-book / Notes" },
  { value: "TEXTBOOK", label: "Textbook" },
  { value: "STORYBOOK", label: "Storybook / E-book" },
  { value: "AUDIO", label: "Audio" },
  { value: "WORKSHEET", label: "Worksheet" },
  { value: "QUIZ", label: "Quiz" },
  { value: "PICTURE", label: "Picture / Chart" },
  { value: "PRACTICAL", label: "Practical" },
  { value: "EXAM_PREP", label: "Past Questions" },
];

const CATEGORIES: { value: Category | ""; label: string; description: string }[] = [
  { value: "", label: "All materials", description: "Every type" },
  { value: "video", label: "Videos", description: "Recorded lessons" },
  { value: "ebook", label: "E-books", description: "E-books, notes and digital reading" },
  { value: "textbook", label: "Textbooks", description: "Textbook resources" },
  { value: "other", label: "Other resources", description: "Worksheets, audio, quizzes and more" },
];

const SOURCES = [
  "Glory Schools", "eLearn Nigeria", "NERDC", "Khan Academy",
  "Khan Academy Kids", "British Council LearnEnglish", "StoryWeaver",
  "OpenStax", "CK-12", "YouTube",
];

const selectClass = "flex h-10 w-full rounded-md border bg-white px-3 text-sm";

export function LearningLibraryClient({
  initialBrowseData,
  classes,
  subjects,
  userRole,
}: {
  initialBrowseData: BrowseData;
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  userRole: string;
  studentClass: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [browseData, setBrowseData] = useState<BrowseData>(initialBrowseData);
  const [classFilter, setClassFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<Category | "">("");
  const [search, setSearch] = useState("");
  const [searchResults, setSearchResults] = useState<LibraryItem[]>([]);
  const [searchTotal, setSearchTotal] = useState(0);
  const [searchHasMore, setSearchHasMore] = useState(false);
  const [searchOffset, setSearchOffset] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [message, setMessage] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadedName, setUploadedName] = useState("");
  const skipInitialFetch = useRef(true);
  const isAdmin = userRole === "ADMIN";

  const [form, setForm] = useState<FormValues>({
    title: "", description: "", type: "NOTES", topic: "",
    sourceName: "", url: "", classId: "", subjectId: "",
  });

  const selectedClass = useMemo(
    () => classes.find((item) => item.id === classFilter) ?? null,
    [classes, classFilter]
  );
  const searching = search.trim().length > 0;

  useEffect(() => {
    setBrowseData(initialBrowseData);
  }, [initialBrowseData]);

  useEffect(() => {
    if (skipInitialFetch.current) {
      skipInitialFetch.current = false;
      return;
    }
    let cancelled = false;
    getLearningLibraryBrowseData({
      classId: classFilter,
      category: categoryFilter,
      offset: 0,
    }).then((result) => {
      if (!cancelled) setBrowseData(result as BrowseData);
    }).catch(() => {
      if (!cancelled) setMessage("Could not load library materials. Please try again.");
    });
    return () => { cancelled = true; };
  }, [classFilter, categoryFilter, initialBrowseData]);

  useEffect(() => {
    const query = search.trim();
    if (!query) {
      setSearchResults([]);
      setSearchTotal(0);
      setSearchHasMore(false);
      setSearchOffset(0);
      setSearchLoading(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearchLoading(true);
      try {
        const result = await searchLearningLibrary({
          query,
          classId: classFilter,
          category: categoryFilter,
          offset: 0,
        });
        if (!cancelled) {
          setSearchResults(result.items as LibraryItem[]);
          setSearchTotal(result.total);
          setSearchHasMore(result.hasMore);
          setSearchOffset(result.items.length);
        }
      } catch {
        if (!cancelled) setMessage("Search could not be completed. Please try again.");
      } finally {
        if (!cancelled) setSearchLoading(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [search, classFilter, categoryFilter]);

  async function loadMoreSearchResults() {
    if (searchLoading || !searchHasMore || !search.trim()) return;
    setSearchLoading(true);
    try {
      const result = await searchLearningLibrary({
        query: search.trim(),
        classId: classFilter,
        category: categoryFilter,
        offset: searchOffset,
      });
      setSearchResults((current) => [...current, ...(result.items as LibraryItem[])]);
      setSearchTotal(result.total);
      setSearchHasMore(result.hasMore);
      setSearchOffset((current) => current + result.items.length);
    } catch {
      setMessage("Could not load more search results. Please try again.");
    } finally {
      setSearchLoading(false);
    }
  }

  async function loadMoreMaterials() {
    if (loadingMore || !browseData.hasMore) return;
    setLoadingMore(true);
    try {
      const result = await getLearningLibraryBrowseData({
        classId: classFilter,
        category: categoryFilter,
        offset: browseData.items.length,
      });
      setBrowseData((current) => ({
        ...current,
        ...result,
        items: [...current.items, ...(result.items as LibraryItem[])],
      }));
    } catch {
      setMessage("Could not load more materials. Please try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  function resetForm() {
    setForm({
      title: "", description: "", type: "NOTES", topic: "",
      sourceName: "", url: "", classId: classFilter, subjectId: "",
    });
    setEditingId(null);
    setUploadedName("");
    setProgress(0);
  }

  function openAddForm() {
    setMessage("");
    resetForm();
    setShowForm(true);
  }

  function openEditForm(item: LibraryItem) {
    setMessage("");
    setForm({
      title: item.title,
      description: item.description ?? "",
      type: item.type,
      topic: item.topic,
      sourceName: item.sourceName ?? "",
      url: item.url,
      classId: item.classId ?? "",
      subjectId: item.subjectId ?? "",
    });
    setEditingId(item.id);
    setUploadedName("");
    setProgress(0);
    setShowForm(true);
  }

  async function handleFile(file: File) {
    setUploading(true);
    setProgress(0);
    setMessage("");
    try {
      const blob = await upload(`library/${file.name}`, file, {
        access: "public",
        handleUploadUrl: "/api/upload",
        multipart: file.size > 5 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
      });
      setForm((current) => ({
        ...current,
        url: blob.url,
        title: current.title || file.name.replace(/\.[^/.]+$/, ""),
        sourceName: current.sourceName || "Glory Schools",
        type: file.type.startsWith("video/")
          ? "VIDEO"
          : file.type.startsWith("audio/")
            ? "AUDIO"
            : file.type.startsWith("image/")
              ? "PICTURE"
              : "NOTES",
      }));
      setUploadedName(file.name);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    startTransition(async () => {
      try {
        const payload = {
          ...form,
          classId: form.classId || undefined,
          subjectId: form.subjectId || undefined,
        };
        if (editingId) {
          await updateLibraryItem(editingId, payload);
          setMessage("Material updated.");
        } else {
          await createLibraryItem(payload);
          setMessage("Material added.");
        }
        resetForm();
        setShowForm(false);
        router.refresh();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not save the material.");
      }
    });
  }

  function handleDelete(id: string) {
    if (!confirm("Delete this material from the library? This cannot be undone.")) return;
    startTransition(async () => {
      try {
        await deleteLibraryItem(id);
        setMessage("Material deleted.");
        router.refresh();
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Could not delete the material.");
      }
    });
  }

  function renderItem(item: LibraryItem) {
    const typeLabel = TYPES.find((type) => type.value === item.type)?.label ?? item.type;
    return (
      <article key={item.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-start">
        <div className="rounded-lg bg-muted p-2">
          {item.type === "VIDEO" ? <PlayCircle className="h-5 w-5" /> :
            item.type === "TEXTBOOK" ? <BookOpen className="h-5 w-5" /> :
              <FileText className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-snug">{item.title}</h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {typeLabel} · {item.class?.name ?? "All classes"} · {item.subject?.name ?? "General"}
            {item.sourceName ? ` · ${item.sourceName}` : ""}
          </p>
          {item.topic && <p className="mt-1 text-sm">Topic: {item.topic}</p>}
          {item.description && <p className="mt-1 text-sm text-muted-foreground">{item.description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <a href={item.url} target="_blank" rel="noopener noreferrer">
              Open <ExternalLink className="ml-1 h-3 w-3" />
            </a>
          </Button>
          {isAdmin && (
            <>
              <Button size="sm" variant="outline" onClick={() => openEditForm(item)} disabled={isPending}>
                <Pencil className="mr-1 h-3 w-3" /> Edit
              </Button>
              <Button size="sm" variant="destructive" onClick={() => handleDelete(item.id)} disabled={isPending}>
                <Trash2 className="mr-1 h-3 w-3" /> Delete
              </Button>
            </>
          )}
        </div>
      </article>
    );
  }

  const noMaterials = browseData.totalItems === 0;
  const currentItems = searching ? searchResults : browseData.items;

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 p-5 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full border border-white/10" />
        <div className="relative">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-300/30 bg-white/10 px-3 py-1 text-xs font-medium text-amber-200">
            <GraduationCap className="h-3.5 w-3.5" /> GLORY SCHOOLS · DIGITAL LEARNING
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Learning Resources</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-blue-100/80">
            A central learning space for lesson videos, textbooks, notes, worksheets, quizzes and subject resources organised by class.
          </p>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "All resources", value: browseData.totalItems, icon: LibraryBig },
              { label: "Videos", value: browseData.categoryCounts.video, icon: PlayCircle },
              { label: "E-books", value: browseData.categoryCounts.ebook, icon: BookOpen },
              { label: "School classes", value: classes.length, icon: Layers3 },
            ].map((metric) => {
              const Icon = metric.icon;
              return <div key={metric.label} className="rounded-xl border border-white/10 bg-white/[0.08] p-3 backdrop-blur-sm sm:p-4">
                <div className="flex items-center justify-between gap-2 text-xs text-blue-100/75"><span>{metric.label}</span><Icon className="h-4 w-4 text-amber-300" /></div>
                <p className="mt-2 text-2xl font-bold tabular-nums sm:text-3xl">{metric.value.toLocaleString()}</p>
              </div>;
            })}
          </div>
        </div>
      </section>

      {message && <div className="rounded-xl border bg-muted px-3 py-2 text-sm" role="status">{message}</div>}

      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search any class, subject, topic or material"
            className="pl-9"
          />
        </div>
        {isAdmin && (
          <Button onClick={openAddForm}>
            <Plus className="mr-1 h-4 w-4" /> Add material
          </Button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {CATEGORIES.map((category) => {
          const active = categoryFilter === category.value;
          const count = category.value === ""
            ? (selectedClass ? browseData.filteredTotal : browseData.totalItems)
            : browseData.categoryCounts[category.value];
          return (
            <button
              key={category.label}
              type="button"
              onClick={() => setCategoryFilter(category.value)}
              className={`rounded-xl border p-3 text-left transition hover:bg-accent ${active ? "border-primary bg-accent" : "bg-card"}`}
              aria-pressed={active}
            >
              <p className="font-medium">{category.label}</p>
              <p className="text-xs text-muted-foreground">{category.description}</p>
              <p className="mt-1 text-xs text-muted-foreground">{count} materials</p>
            </button>
          );
        })}
      </div>

      {showForm && isAdmin && (
        <Card>
          <CardHeader>
            <CardTitle>{editingId ? "Edit library material" : "Add to the digital library"}</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Title</Label>
                  <Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
                </div>
                <div className="space-y-1.5">
                  <Label>Material type</Label>
                  <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as ItemType })} className={selectClass}>
                    {TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Class</Label>
                  <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })} className={selectClass}>
                    <option value="">All classes</option>
                    {classes.map((schoolClass) => <option key={schoolClass.id} value={schoolClass.id}>{schoolClass.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Subject</Label>
                  <select value={form.subjectId} onChange={(e) => setForm({ ...form, subjectId: e.target.value })} className={selectClass}>
                    <option value="">General (no subject)</option>
                    {subjects.map((subject) => <option key={subject.id} value={subject.id}>{subject.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label>Topic</Label>
                  <Input value={form.topic} onChange={(e) => setForm({ ...form, topic: e.target.value })} list="library-topic-suggestions" required />
                  <datalist id="library-topic-suggestions">
                    {browseData.topicSuggestions.map((topic) => <option key={topic} value={topic} />)}
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <Label>Source (optional)</Label>
                  <Input value={form.sourceName} onChange={(e) => setForm({ ...form, sourceName: e.target.value })} list="library-source-suggestions" />
                  <datalist id="library-source-suggestions">
                    {SOURCES.map((source) => <option key={source} value={source} />)}
                  </datalist>
                </div>
                <div className="space-y-1.5">
                  <Label>Link</Label>
                  <Input value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} type="url" placeholder="https://..." required />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Or upload a file (PDF, Word, PowerPoint, video, audio or picture)</Label>
                  <Input type="file" disabled={uploading} accept="video/*,audio/*,image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip" onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFile(file);
                  }} />
                  {uploading && <p className="text-xs text-muted-foreground">Uploading… {progress}%</p>}
                  {!uploading && uploadedName && <p className="text-xs text-emerald-600">Uploaded: {uploadedName}. The link has been filled in.</p>}
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>Short description (optional)</Label>
                  <Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Only upload or link material that Glory Schools owns or has permission to share.
              </p>
              <div className="flex gap-2">
                <Button type="submit" disabled={isPending || uploading}>{isPending ? "Saving…" : editingId ? "Save changes" : "Save material"}</Button>
                <Button type="button" variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {!searching && !classFilter && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold">Browse by class</h2>
            <p className="text-sm text-muted-foreground">Choose a class to see its materials. School-wide materials are included too.</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {classes.map((schoolClass) => (
              <button
                key={schoolClass.id}
                type="button"
                onClick={() => setClassFilter(schoolClass.id)}
                className="flex items-center gap-3 rounded-xl border bg-card p-4 text-left shadow-sm transition hover:bg-accent"
              >
                <Folder className="h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1 font-medium">{schoolClass.name}</span>
                <span className="rounded-full bg-muted px-2 py-1 text-xs">{browseData.classCounts[schoolClass.id] ?? 0}</span>
              </button>
            ))}
          </div>
          {classes.length === 0 && <p className="text-sm text-muted-foreground">No classes have been configured yet.</p>}
        </section>
      )}

      {classFilter && !searching && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">{selectedClass?.name ?? "Selected class"} materials</h2>
              <p className="text-sm text-muted-foreground">Showing {browseData.items.length} of {browseData.filteredTotal} materials</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => setClassFilter("")}>
              <ArrowLeft className="mr-1 h-4 w-4" /> All classes
            </Button>
          </div>
          {currentItems.map((item) => renderItem(item))}
          {browseData.items.length === 0 && <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">No materials match this class and category yet.</p>}
          {browseData.hasMore && <div className="flex justify-center pt-2"><Button variant="outline" onClick={loadMoreMaterials} disabled={loadingMore}>{loadingMore ? "Loading…" : "Load more materials"}</Button></div>}
        </section>
      )}

      {searching && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Search results</h2>
          <p className="text-sm text-muted-foreground">{searchLoading && searchResults.length === 0 ? "Searching…" : `Showing ${searchResults.length} of ${searchTotal} results`}</p>
          {searchResults.map((item) => renderItem(item))}
          {!searchLoading && searchResults.length === 0 && <p className="text-sm text-muted-foreground">No materials match your search.</p>}
          {searchHasMore && <div className="flex justify-center pt-2"><Button variant="outline" onClick={loadMoreSearchResults} disabled={searchLoading}>{searchLoading ? "Loading…" : "Load more results"}</Button></div>}
        </section>
      )}

      {!searching && !classFilter && noMaterials && (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          The digital library is empty. Only the school administrator can add materials.
        </div>
      )}
    </div>
  );
}
