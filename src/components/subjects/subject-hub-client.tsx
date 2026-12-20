"use client";

import { useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { upload } from "@vercel/blob/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  EyeOff,
  FileText,
  GraduationCap,
  Link2,
  Lock,
  Paperclip,
  Plus,
  Presentation,
  Send,
  ShieldCheck,
  Trash2,
  Unlock,
  UploadCloud,
  UserSquare2,
  Video,
  X,
} from "lucide-react";
import {
  addSubjectMaterial,
  removeSubjectMaterial,
  getSubjectMaterialView,
  setPapersRelease,
} from "@/server/actions/subject-hub";
import type { HubMaterial, SubjectHubData } from "@/lib/subject-hub-types";

type MaterialKind = "NOTE" | "SLIDE" | "VIDEO" | "ASSIGNMENT" | "OTHER";

const KINDS: Record<string, { label: string; icon: React.ComponentType<{ className?: string }>; tone: string }> = {
  NOTE: { label: "E-note", icon: FileText, tone: "bg-emerald-100 text-emerald-700" },
  SLIDE: { label: "Slides", icon: Presentation, tone: "bg-violet-100 text-violet-700" },
  VIDEO: { label: "Video", icon: Video, tone: "bg-rose-100 text-rose-700" },
  ASSIGNMENT: { label: "Assignment", icon: ClipboardList, tone: "bg-sky-100 text-sky-700" },
  PAST_PAPER: { label: "Past paper", icon: FileText, tone: "bg-amber-100 text-amber-700" },
  OTHER: { label: "Other", icon: Paperclip, tone: "bg-slate-100 text-slate-700" },
};

type ReaderState = { title: string; content: string | null; fileUrl: string; canDownload: boolean } | null;

function embedFor(url: string): { kind: "iframe" | "image" | "video"; src: string } {
  const bare = url.split("?")[0].toLowerCase();
  const drive = url.match(/drive\.google\.com\/file\/d\/([^/?#]+)/);
  if (drive) return { kind: "iframe", src: `https://drive.google.com/file/d/${drive[1]}/preview` };
  const gdoc = url.match(/docs\.google\.com\/(document|presentation|spreadsheets)\/d\/([^/?#]+)/);
  if (gdoc) return { kind: "iframe", src: `https://docs.google.com/${gdoc[1]}/d/${gdoc[2]}/preview` };
  if (/\.(png|jpe?g|gif|webp)$/.test(bare)) return { kind: "image", src: url };
  if (/\.(mp4|webm|mov)$/.test(bare)) return { kind: "video", src: url };
  if (/\.pdf$/.test(bare)) return { kind: "iframe", src: url };
  if (/\.(docx?|pptx?|xlsx?)$/.test(bare)) {
    return { kind: "iframe", src: `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}` };
  }
  return { kind: "iframe", src: `https://docs.google.com/gview?embedded=1&url=${encodeURIComponent(url)}` };
}

function niceDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function SubjectHubClient({
  data,
  initialClassId,
}: {
  data: SubjectHubData;
  initialClassId?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const first = data.classes.find((c) => c.classId === initialClassId)?.classId ?? data.classes[0]?.classId ?? "";
  const [classId, setClassId] = useState(first);
  const [showForm, setShowForm] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);

  // upload form
  const inputRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [kind, setKind] = useState<MaterialKind>("NOTE");
  const [fileUrl, setFileUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [forStudents, setForStudents] = useState(false);
  const [allClasses, setAllClasses] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reader, setReader] = useState<ReaderState>(null);
  const [readerLoading, setReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState("");

  async function openReader(m: HubMaterial) {
    setReader({ title: m.title, content: null, fileUrl: "", canDownload: data.canManage });
    setReaderError("");
    setReaderLoading(true);
    try {
      const view = await getSubjectMaterialView(m.id);
      setReader({ title: view.title, content: view.content, fileUrl: view.fileUrl, canDownload: data.canManage });
    } catch (err) {
      setReaderError((err as Error).message || "Could not open this note.");
    } finally {
      setReaderLoading(false);
    }
  }

  const current = data.classes.find((c) => c.classId === classId);
  const classNotes = (id: string) =>
    data.materials.filter((m) => m.classId === id || m.classId === null);
  const hasNote = (id: string) => classNotes(id).some((m) => m.type === "NOTE");
  const papersOf = (id: string) => data.papers.filter((p) => p.classId === id);

  const materials: HubMaterial[] = current ? classNotes(current.classId) : [];
  const papers = current ? papersOf(current.classId) : [];
  const publishedCount = papers.filter((p) => p.released).length;
  const noteCoverage = data.classes.filter((c) => hasNote(c.classId)).length;

  function notify(text: string, error = false) {
    setMessage(text);
    setIsError(error);
  }

  function resetForm() {
    setTitle("");
    setDescription("");
    setKind("NOTE");
    setFileUrl("");
    setFileName("");
    setForStudents(false);
    setAllClasses(false);
    setProgress(0);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setProgress(0);
    notify("");
    try {
      const blob = await upload(`materials/${file.name}`, file, {
        access: "public",
        handleUploadUrl: "/api/upload",
        multipart: file.size > 5 * 1024 * 1024,
        onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
      });
      setFileUrl(blob.url);
      setFileName(file.name);
      if (!title.trim()) setTitle(file.name.replace(/\.[^/.]+$/, ""));
      if (file.type.startsWith("video/")) setKind("VIDEO");
    } catch (err) {
      notify((err as Error).message || "The file could not be uploaded.", true);
    } finally {
      setUploading(false);
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        await addSubjectMaterial({
          subjectId: data.subject.id,
          classId: allClasses ? null : classId,
          title,
          description,
          type: kind,
          fileUrl,
          visibleToStudents: forStudents,
        });
        resetForm();
        setShowForm(false);
        notify(
          current?.teacherName
            ? `Saved. ${current.teacherName} can open it right now.`
            : "Saved. It will appear for whoever you assign to this class."
        );
        router.refresh();
      } catch (err) {
        notify((err as Error).message || "Could not save this material.", true);
      }
    });
  }

  function handleRemove(m: HubMaterial) {
    if (!confirm(`Remove "${m.title}"? Teachers will no longer see it.`)) return;
    startTransition(async () => {
      try {
        await removeSubjectMaterial(m.id);
        notify("Material removed.");
        router.refresh();
      } catch (err) {
        notify((err as Error).message || "Could not remove it.", true);
      }
    });
  }

  function handleRelease(examId: string | undefined, released: boolean) {
    if (!current) return;
    const what = examId ? "this paper" : `every ${current.className} paper`;
    if (released && !confirm(`Publish ${what} to the teacher? They will be able to open the questions.`)) return;
    startTransition(async () => {
      try {
        const res = await setPapersRelease({
          subjectId: data.subject.id,
          classId: current.classId,
          examId,
          released,
        });
        notify(
          released
            ? `Published ${res.count} paper${res.count === 1 ? "" : "s"}. The teacher can see them now.`
            : `Withdrawn ${res.count} paper${res.count === 1 ? "" : "s"}. They are hidden from teachers again.`
        );
        router.refresh();
      } catch (err) {
        notify((err as Error).message || "Could not update the paper.", true);
      }
    });
  }

  const backHref = data.canManage ? "/dashboard/subjects" : "/dashboard/my-subjects";

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-gold/25 bg-gradient-to-br from-[#101d3b] via-[#172b52] to-[#263b65] p-5 text-white shadow-xl sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 h-72 w-72 rounded-full border-[28px] border-white/5" />
        <div className="pointer-events-none absolute -bottom-28 right-1/4 h-64 w-64 rounded-full bg-gold/10 blur-3xl" />
        <div className="pointer-events-none absolute -left-10 bottom-0 h-40 w-40 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="relative space-y-5">
          <Link href={backHref} className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs font-semibold text-white/80 transition hover:bg-white/10">
            <ArrowLeft className="h-3.5 w-3.5" /> {data.canManage ? "All subjects" : "My subjects"}
          </Link>
          <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex items-start gap-4">
              <div className="rounded-2xl border border-gold/40 bg-white/10 p-3.5 text-gold"><BookOpen className="h-8 w-8" /></div>
              <div>
                <span className="rounded-md bg-gold px-2 py-0.5 text-[11px] font-bold tracking-wide text-[#17233f]">{data.subject.code}</span>
                <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{data.subject.name}</h1>
                <p className="mt-1.5 max-w-xl text-sm leading-6 text-white/70">
                  Subject workspace: e-notes and teaching materials, and exam questions that stay locked until you publish them.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:gap-3 lg:min-w-[380px]">
              <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
                <GraduationCap className="mb-2 h-5 w-5 text-gold" />
                <p className="text-2xl font-bold tabular-nums">{data.classes.length}</p>
                <p className="text-[11px] font-semibold text-white/65">Classes</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
                <FileText className="mb-2 h-5 w-5 text-emerald-300" />
                <p className="text-2xl font-bold tabular-nums">{noteCoverage}<span className="text-sm font-medium text-white/60">/{data.classes.length}</span></p>
                <p className="text-[11px] font-semibold text-white/65">With e-notes</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/10 p-3 backdrop-blur-sm">
                <Unlock className="mb-2 h-5 w-5 text-amber-300" />
                <p className="text-2xl font-bold tabular-nums">{data.papers.filter((p) => p.released).length}<span className="text-sm font-medium text-white/60">/{data.papers.length}</span></p>
                <p className="text-[11px] font-semibold text-white/65">Papers published</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {message && (
        <div className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${isError ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-900"}`}>
          <span className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />{message}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setMessage("")}><X className="h-4 w-4" /></button>
        </div>
      )}

      {/* Class selector */}
      {data.classes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <GraduationCap className="mx-auto mb-3 h-8 w-8 text-slate-400" />
          <h3 className="font-semibold text-slate-900">This subject is not assigned to any class yet</h3>
          <p className="mt-1 text-sm text-muted-foreground">Assign it to a class and teacher from the Subjects page, then come back to add its e-notes.</p>
        </div>
      ) : (
        <>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {data.classes.map((c) => {
              const active = c.classId === classId;
              const noted = hasNote(c.classId);
              const ps = papersOf(c.classId);
              return (
                <button
                  key={c.classId}
                  type="button"
                  onClick={() => setClassId(c.classId)}
                  className={`group shrink-0 rounded-2xl border px-4 py-3 text-left transition ${active ? "border-[#172b52] bg-[#172b52] text-white shadow-lg" : "border-slate-200 bg-white text-slate-800 hover:-translate-y-0.5 hover:border-gold/60 hover:shadow-md"}`}
                >
                  <span className="block text-sm font-bold">{c.className}</span>
                  <span className={`mt-1 flex items-center gap-2 text-[11px] font-medium ${active ? "text-white/70" : "text-slate-500"}`}>
                    <span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${noted ? "bg-emerald-400" : "bg-amber-400"}`} />{noted ? "E-note ready" : "No e-note"}</span>
                    {data.canManage && <span>· {ps.filter((p) => p.released).length}/{ps.length} papers</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {current && (
            <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <span className={`rounded-xl p-2.5 ${current.teacherName ? "bg-indigo-100 text-indigo-700" : "bg-amber-100 text-amber-700"}`}><UserSquare2 className="h-5 w-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{current.className} teacher</p>
                <p className={`truncate text-sm font-bold ${current.teacherName ? "text-slate-900" : "text-amber-700"}`}>{current.teacherName ?? "No teacher assigned yet"}</p>
              </div>
              {data.canManage && (
                <p className="max-w-md text-xs leading-5 text-slate-500">
                  <ShieldCheck className="mr-1 inline h-3.5 w-3.5 text-emerald-600" />
                  E-notes reach the teacher automatically. Exam questions stay hidden until you publish them.
                </p>
              )}
            </div>
          )}

          <div className="grid gap-5 lg:grid-cols-2">
            {/* E-notes */}
            <section className="overflow-hidden rounded-3xl border border-emerald-200 bg-white shadow-sm">
              <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-emerald-600 to-teal-600 p-5 text-white">
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-white/15 p-2.5"><FileText className="h-5 w-5" /></span>
                  <div>
                    <h2 className="text-lg font-bold">E-notes & materials</h2>
                    <p className="text-xs text-emerald-50/85">{current?.teacherName ? `Open to ${current.teacherName} automatically` : "Open to the assigned teacher automatically"}</p>
                  </div>
                </div>
                {data.canManage && (
                  <Button type="button" size="sm" className="bg-white text-emerald-800 hover:bg-emerald-50" onClick={() => setShowForm((v) => !v)}>
                    <Plus className="mr-1 h-4 w-4" /> Add
                  </Button>
                )}
              </header>

              {showForm && data.canManage && (
                <form onSubmit={handleSave} className="space-y-4 border-b border-emerald-100 bg-emerald-50/50 p-5">
                  <div
                    className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-emerald-300 bg-white p-5 text-center transition hover:border-emerald-500"
                    onClick={() => inputRef.current?.click()}
                  >
                    <UploadCloud className="h-7 w-7 text-emerald-600" />
                    {uploading ? (
                      <>
                        <p className="text-sm font-semibold text-emerald-800">Uploading… {progress}%</p>
                        <div className="h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-emerald-100"><div className="h-full bg-emerald-600 transition-all" style={{ width: `${progress}%` }} /></div>
                      </>
                    ) : fileName ? (
                      <p className="text-sm font-semibold text-emerald-800">{fileName} — ready</p>
                    ) : (
                      <>
                        <p className="text-sm font-semibold text-slate-800">Tap to upload the e-note</p>
                        <p className="text-xs text-slate-500">PDF, Word, slides, images or video</p>
                      </>
                    )}
                    <input ref={inputRef} type="file" className="hidden" onChange={handleFile} accept="video/*,audio/*,image/*,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.zip" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" /> Or paste a link</Label>
                    <Input value={fileUrl} onChange={(e) => setFileUrl(e.target.value)} placeholder="https://…" />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
                    <div className="space-y-1.5"><Label>Title</Label><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. First Term E-note — Algebra" required /></div>
                    <div className="space-y-1.5"><Label>Type</Label>
                      <select value={kind} onChange={(e) => setKind(e.target.value as MaterialKind)} className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                        <option value="NOTE">E-note</option><option value="SLIDE">Slides</option><option value="VIDEO">Video</option><option value="ASSIGNMENT">Assignment</option><option value="OTHER">Other</option>
                      </select>
                    </div>
                  </div>
                  <div className="space-y-1.5"><Label>Short description (optional)</Label><Input value={description} onChange={(e) => setDescription(e.target.value)} /></div>
                  <div className="space-y-2 rounded-xl border border-emerald-100 bg-white p-3 text-sm">
                    <label className="flex items-center gap-2"><input type="checkbox" checked={allClasses} onChange={(e) => setAllClasses(e.target.checked)} /> Share with every class that has this subject</label>
                    <label className="flex items-center gap-2"><input type="checkbox" checked={forStudents} onChange={(e) => setForStudents(e.target.checked)} /> Also show to students (teachers always see it)</label>
                  </div>
                  <div className="flex gap-2">
                    <Button type="submit" disabled={isPending || uploading} className="bg-emerald-600 hover:bg-emerald-700">{isPending ? "Saving…" : `Save to ${allClasses ? "all classes" : current?.className ?? "class"}`}</Button>
                    <Button type="button" variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</Button>
                  </div>
                </form>
              )}

              <div className="space-y-3 p-5">
                {materials.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-emerald-300 bg-emerald-50/40 p-8 text-center">
                    <FileText className="mx-auto mb-2 h-8 w-8 text-emerald-500" />
                    <p className="font-semibold text-slate-900">No e-note for {current?.className} yet</p>
                    <p className="mt-1 text-sm text-slate-500">{data.canManage ? "Add the e-note and it reaches the teacher instantly." : "The administrator has not added one yet."}</p>
                    {data.canManage && <Button type="button" size="sm" className="mt-4 bg-emerald-600 hover:bg-emerald-700" onClick={() => setShowForm(true)}><Plus className="mr-1 h-4 w-4" /> Add the e-note</Button>}
                  </div>
                ) : (
                  materials.map((m) => {
                    const meta = KINDS[m.type] ?? KINDS.OTHER;
                    const Icon = meta.icon;
                    return (
                      <article key={m.id} className="flex items-start gap-3 rounded-2xl border border-slate-200 p-3.5 transition hover:border-emerald-300 hover:shadow-sm">
                        <span className={`rounded-xl p-2.5 ${meta.tone}`}><Icon className="h-5 w-5" /></span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold text-slate-900">{m.title}</p>
                          {m.description && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{m.description}</p>}
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                            <span className={`rounded-full px-2 py-0.5 font-semibold ${meta.tone}`}>{meta.label}</span>
                            {m.classId === null && <span className="rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600">All classes</span>}
                            {data.canManage && (m.visibleToStudents
                              ? <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-700">Students can see</span>
                              : <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 font-semibold text-slate-600"><EyeOff className="h-3 w-3" />Teachers only</span>)}
                            <span className="text-slate-400">{niceDate(m.createdAt)}</span>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button type="button" onClick={() => openReader(m)} aria-label={`Read ${m.title}`} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-50"><BookOpen className="h-4 w-4" /> Read</button>
                          {data.canManage && <button type="button" aria-label={`Remove ${m.title}`} onClick={() => handleRemove(m)} disabled={isPending} className="rounded-lg p-2 text-red-600 transition hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>}
                        </div>
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            {reader && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-6" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setReader(null); }}>
                <section role="dialog" aria-modal="true" aria-label={reader.title} className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
                  <header className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
                    <h2 className="min-w-0 truncate text-sm font-bold text-slate-900 sm:text-base">{reader.title}</h2>
                    <div className="flex shrink-0 items-center gap-2">
                      {reader.canDownload && reader.fileUrl && (
                        <a href={reader.fileUrl} download className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">Download</a>
                      )}
                      <button type="button" onClick={() => setReader(null)} aria-label="Close" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><X className="h-4 w-4" /></button>
                    </div>
                  </header>
                  <div className="min-h-0 flex-1 overflow-auto bg-slate-50">
                    {readerLoading ? (
                      <p className="p-6 text-sm text-slate-500">Opening note…</p>
                    ) : readerError ? (
                      <p className="p-6 text-sm text-red-600">{readerError}</p>
                    ) : reader.content ? (
                      <article className="whitespace-pre-wrap break-words bg-white p-5 text-sm leading-7 sm:p-8">{reader.content}</article>
                    ) : reader.fileUrl ? (
                      (() => {
                        const e = embedFor(reader.fileUrl);
                        if (e.kind === "image") return <img src={e.src} alt={reader.title} className="mx-auto max-h-full" />;
                        if (e.kind === "video") return <video src={e.src} controls className="mx-auto max-h-full w-full" />;
                        return <iframe src={e.src} title={reader.title} className="h-full w-full border-0" />;
                      })()
                    ) : null}
                  </div>
                </section>
              </div>
            )}

            {/* Exam questions */}
            <section className="overflow-hidden rounded-3xl border border-amber-200 bg-white shadow-sm">
              <header className="flex items-center justify-between gap-3 bg-gradient-to-r from-[#172b52] to-[#263b65] p-5 text-white">
                <div className="flex items-center gap-3">
                  <span className="rounded-xl bg-white/10 p-2.5 text-gold"><Lock className="h-5 w-5" /></span>
                  <div>
                    <h2 className="text-lg font-bold">Exam questions</h2>
                    <p className="text-xs text-white/70">{data.canManage ? "Locked for teachers until you publish" : "Published by the administrator"}</p>
                  </div>
                </div>
                {data.canManage && papers.length > 1 && (
                  <Button type="button" size="sm" className="bg-gold text-[#17233f] hover:bg-gold/90" disabled={isPending} onClick={() => handleRelease(undefined, publishedCount < papers.length)}>
                    <Send className="mr-1 h-4 w-4" /> {publishedCount < papers.length ? "Publish all" : "Withdraw all"}
                  </Button>
                )}
              </header>
              <div className="space-y-3 p-5">
                {papers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-amber-300 bg-amber-50/40 p-8 text-center">
                    <Lock className="mx-auto mb-2 h-8 w-8 text-amber-500" />
                    <p className="font-semibold text-slate-900">{data.canManage ? `No exam questions for ${current?.className} yet` : "No published exam papers yet"}</p>
                    <p className="mt-1 text-sm text-slate-500">{data.canManage ? "Load the questions first, then publish them here when you are ready." : "Your papers appear here as soon as the administrator publishes them."}</p>
                    {data.canManage && <Link href="/dashboard/exams/questions" className="mt-4 inline-flex rounded-lg bg-[#172b52] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#1f3a6b]">Go to exam questions</Link>}
                  </div>
                ) : (
                  papers.map((p) => (
                    <article key={`${p.examId}-${p.classId}`} className={`rounded-2xl border p-4 transition ${p.released ? "border-emerald-200 bg-emerald-50/40" : "border-amber-200 bg-amber-50/40"}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-slate-900">{p.examName}</p>
                          <p className="text-xs text-slate-500">{[p.termName, p.yearName].filter(Boolean).join(" · ") || "Examination"}</p>
                        </div>
                        {p.released ? (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white"><Unlock className="h-3 w-3" />Published</span>
                        ) : (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white"><Lock className="h-3 w-3" />Locked</span>
                        )}
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">{p.objective} objective</span>
                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">{p.theory} theory</span>
                        <span className="rounded-lg bg-white px-2.5 py-1 shadow-sm">{p.totalMarks} marks</span>
                        {p.released && p.releasedAt && <span className="text-[11px] font-medium text-slate-400">published {niceDate(p.releasedAt)}</span>}
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Link href="/dashboard/exams/questions" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-gold/60">View questions <ExternalLink className="h-3 w-3" /></Link>
                        {data.canManage && (
                          p.released ? (
                            <Button type="button" size="sm" variant="outline" className="h-8 border-amber-300 text-amber-800 hover:bg-amber-50" disabled={isPending} onClick={() => handleRelease(p.examId, false)}><Lock className="mr-1 h-3.5 w-3.5" />Withdraw</Button>
                          ) : (
                            <Button type="button" size="sm" className="h-8 bg-emerald-600 hover:bg-emerald-700" disabled={isPending} onClick={() => handleRelease(p.examId, true)}><Send className="mr-1 h-3.5 w-3.5" />Publish to teacher</Button>
                          )
                        )}
                      </div>
                    </article>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
