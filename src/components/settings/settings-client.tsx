"use client";

import { useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { updateSchoolSettings } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Settings = {
  id: string;
  name: string;
  motto: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  logoUrl: string | null;
  principal: string | null;
};

export function SettingsClient({ settings }: { settings: Settings }) {
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl || "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function uploadLogo(file: File) {
    if (!file.type.startsWith("image/")) {
      setMessage("Please choose an image file (PNG or JPG).");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setMessage("Logo must be under 5 MB.");
      return;
    }
    setUploading(true);
    setMessage("");
    try {
      const blob = await upload(`school-logo/${file.name}`, file, {
        access: "public",
        handleUploadUrl: "/api/upload",
        multipart: false,
      });
      setLogoUrl(blob.url);
      setMessage("Logo uploaded. Save your settings to apply it to school documents.");
    } catch (err: unknown) {
      setMessage(err instanceof Error ? err.message : "Logo upload failed. Try again.");
    } finally {
      setUploading(false);
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(async () => {
      try {
        await updateSchoolSettings({
          name: fd.get("name") as string,
          motto: (fd.get("motto") as string) || undefined,
          address: (fd.get("address") as string) || undefined,
          phone: (fd.get("phone") as string) || undefined,
          email: (fd.get("email") as string) || undefined,
          website: (fd.get("website") as string) || undefined,
          logoUrl: logoUrl || undefined,
          principal: (fd.get("principal") as string) || undefined,
        });
        setMessage("School profile saved. Receipts, report cards and ID cards will use these details.");
      } catch (err: unknown) {
        setMessage(err instanceof Error ? err.message : "Failed to save school settings.");
      }
    });
  }

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-blue-950 to-blue-800 p-5 text-white shadow-lg sm:p-7">
        <div className="absolute -right-12 -top-16 h-48 w-48 rounded-full border-[24px] border-white/10" />
        <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <div className="mb-3 inline-flex items-center rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] text-blue-100">
              Administration · School identity
            </div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">School profile & branding</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
              Keep the official school details consistent across receipts, report cards, student ID cards and other documents.
            </p>
          </div>
          <div className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 backdrop-blur">
            <p className="text-xs font-medium uppercase tracking-wide text-blue-100">Profile in use</p>
            <p className="mt-1 text-lg font-bold">{settings.name || "School name not set"}</p>
            <p className="mt-1 text-xs text-blue-100">{settings.address || "Add the school address below"}</p>
          </div>
        </div>
      </section>

      {message && (
        <div role="status" className="flex items-start justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          <span>{message}</span>
          <button type="button" className="shrink-0 font-semibold underline underline-offset-2" onClick={() => setMessage("")}>Dismiss</button>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-5">
        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <CardHeader className="border-b bg-slate-50/80 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-100 text-lg font-bold text-blue-800">01</div>
              <div>
                <CardTitle className="text-base sm:text-lg">Official school details</CardTitle>
                <CardDescription className="mt-1">These details identify the school on printed and digital records.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-x-5 gap-y-4 p-5 sm:grid-cols-2 sm:p-6">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="school-name">School name <span className="text-red-600">*</span></Label>
              <Input id="school-name" name="name" defaultValue={settings.name} required className="h-11" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="school-motto">School motto</Label>
              <Input id="school-motto" name="motto" defaultValue={settings.motto || ""} placeholder="To God Be the Glory" className="h-11" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="school-address">Official address</Label>
              <Input id="school-address" name="address" defaultValue={settings.address || ""} placeholder="Street, town, state" className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="school-phone">Telephone</Label>
              <Input id="school-phone" name="phone" defaultValue={settings.phone || ""} placeholder="+234..." className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="school-email">Official email</Label>
              <Input id="school-email" name="email" type="email" defaultValue={settings.email || ""} placeholder="office@school.edu.ng" className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="school-website">Website</Label>
              <Input id="school-website" name="website" defaultValue={settings.website || ""} placeholder="https://..." className="h-11" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="school-principal">Principal / Head teacher</Label>
              <Input id="school-principal" name="principal" defaultValue={settings.principal || ""} placeholder="Name and title" className="h-11" />
            </div>
          </CardContent>
        </Card>

        <Card className="overflow-hidden border-slate-200 shadow-sm">
          <CardHeader className="border-b bg-slate-50/80 px-5 py-4 sm:px-6">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-lg font-bold text-amber-800">02</div>
              <div>
                <CardTitle className="text-base sm:text-lg">School crest & logo</CardTitle>
                <CardDescription className="mt-1">Upload the official crest used on ID cards and school documents.</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-5 sm:p-6">
            <div className="flex flex-col gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 sm:flex-row sm:items-center">
              <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-white shadow-sm">
                {logoUrl ? <img src={logoUrl} alt="School logo preview" className="h-full w-full object-contain p-2" /> : <span className="px-2 text-center text-xs font-medium text-slate-400">No logo uploaded</span>}
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-semibold text-slate-900">Official school logo</p>
                <p className="mt-1 text-sm text-muted-foreground">PNG or JPG · Maximum file size 5 MB.</p>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void uploadLogo(file);
                  }}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" disabled={uploading} onClick={() => fileRef.current?.click()}>
                    {uploading ? "Uploading logo…" : "Upload logo"}
                  </Button>
                  {logoUrl && <Button type="button" variant="ghost" onClick={() => setLogoUrl("")}>Remove from profile</Button>}
                </div>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <Label htmlFor="logo-url">Or enter a logo image URL</Label>
              <Input id="logo-url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://..." className="h-11" />
            </div>
          </CardContent>
        </Card>

        <div className="sticky bottom-3 z-10 flex flex-col gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <p className="text-xs text-muted-foreground">Changes apply after you save. Existing school records are not rewritten.</p>
          <Button type="submit" disabled={isPending || uploading} className="h-11 w-full bg-blue-800 px-7 hover:bg-blue-900 sm:w-auto">
            {isPending ? "Saving school profile…" : "Save school settings"}
          </Button>
        </div>
      </form>
    </div>
  );
}
