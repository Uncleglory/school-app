import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { InstallPrompt } from "@/components/layout/install-prompt";
import { getSchoolSettings } from "@/server/actions/settings";
import { VoiceAssistant } from "@/components/voice/voice-assistant";
import { VOICE_SESSION_ROLES } from "@/lib/voice-agent-token";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const settings = await getSchoolSettings();

  // Only shown once the three voice settings exist on the server, and only to
  // roles that may use it.
  const voiceReady =
    Boolean(
      process.env.ELEVENLABS_API_KEY &&
        process.env.ELEVENLABS_AGENT_ID &&
        process.env.VOICE_AGENT_API_KEY
    ) && (VOICE_SESSION_ROLES as readonly string[]).includes(session.user.role);

  return (
    <div data-dashboard-shell className="flex min-h-screen bg-background">
      <Sidebar role={session.user.role} schoolName={settings.name} />
      <div className="flex flex-1 flex-col min-w-0">
        <Header user={session.user} schoolName={settings.name} />
        <main className="flex-1 overflow-y-auto p-4 md:p-8">
          <InstallPrompt />
          {children}
        </main>
      </div>
      {voiceReady && <VoiceAssistant role={session.user.role} />}
    </div>
  );
}
