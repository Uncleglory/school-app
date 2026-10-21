"use client";

import { useRef, useState, useTransition } from "react";
import { upload } from "@vercel/blob/client";
import { updateSchoolSettings } from "@/server/actions/settings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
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
      setMessage("Logo uploaded. Click Save Settings to apply it on ID cards and documents.");
    } catch (err: any) {
      setMessage(err?.message || "Logo upload failed. Try again.");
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
        setMessage("Settings saved. Receipts, report cards and Student ID Cards will use these details.");
      } catch (err: any) {
        setMessage(err.message || "Failed to save");
      }
    });
  }

  return (
    <div className="space-y-4 max-w-2xl">
      {message && (
        <div className="rounded-md bg-emerald-50 border border-emerald-200 px-4 py-2 text-sm text-emerald-800">
          {message}
          <button className="ml-3 underline" onClick={() => setMessage("")}>dismiss</button>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>School Profile</CardTitle>
          <CardDescription>
            These details appear on receipts, report cards, Student ID Cards and official documents.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label>School Name *</Label>
                <Input name="name" defaultValue={settings.name} required />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Motto</Label>
                <Input name="motto" defaultValue={settings.motto || ""} placeholder="To God Be the Glory" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>Address</Label>
                <Input name="address" defaultValue={settings.address || ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input name="phone" defaultValue={settings.phone || ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input name="email" type="email" defaultValue={settings.email || ""} />
              </div>
              <div className="space-y-1.5">
                <Label>Website</Label>
                <Input name="website" defaultValue={settings.website || ""} placeholder="https://..." />
              </div>
              <div className="space-y-1.5">
                <Label>Principal / Head Teacher</Label>
                <Input name="principal" defaultValue={settings.principal || ""} />
              </div>

              <div className="space-y-2 sm:col-span-2 rounded-lg border p-3">
                <Label>School logo (shown on Student ID Cards)</Label>
                <div className="flex flex-wrap items-center gap-3">
                  {logoUrl ? (
                    <img src={logoUrl} alt="School logo" className="h-16 w-16 object-contain rounded border bg-white" />
                  ) : (
                    <div className="flex h-16 w-16 items-center justify-center rounded border bg-muted text-xs text-muted-foreground">No logo</div>
                  )}
                  <div className="space-y-1">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f) void uploadLogo(f);
                      }}
                    />
                    <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
                      {uploading ? "Uploading…" : "Upload crest / logo"}
                    </Button>
                    <p className="text-xs text-muted-foreground">PNG or JPG, under 5 MB. Then click Save Settings.</p>
                  </div>
                </div>
                <div className="space-y-1.5 pt-1">
                  <Label className="text-xs text-muted-foreground">Or paste a logo URL</Label>
                  <Input
                    value={logoUrl}
                    onChange={(e) => setLogoUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>
              </div>
            </div>
            <Button type="submit" disabled={isPending || uploading}>
              {isPending ? "Saving..." : "Save Settings"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
