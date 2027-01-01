"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, X } from "lucide-react";
import { Conversation } from "@elevenlabs/client";
import { navItems } from "@/config/navigation";
import { resolveVoicePage } from "@/lib/voice-pages";

type Phase = "idle" | "starting" | "listening" | "speaking" | "error";
type Line = { who: "you" | "assistant"; text: string };
type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CARD" | "MOBILE_MONEY" | "CHEQUE";
type PaymentDraft = { invoiceId: string; amount: number; method: PaymentMethod; reference?: string };
type PendingApproval = { token: string; preparedAtUserTurn: number };
type PendingWriteApproval = { token: string; preparedAtUserTurn: number };
type PendingBroadcastApproval = { token: string; preparedAtUserTurn: number; readbackTerms: string[]; readbackText: string; readbackComplete: boolean };
function normalizeVoiceText(value: string) { return value.toLowerCase().replace(/[^a-z0-9\\s]/g, " ").replace(/\\s+/g, " ").trim(); }
const EXACT_AFFIRMATIVES = new Set(["yes", "yes please", "go ahead", "that's correct", "that is correct", "correct", "proceed", "do it", "please proceed"]);
type Session = Awaited<ReturnType<typeof Conversation.startSession>>;

function describeConnectionError(value: unknown): string {
  if (!(value instanceof Error)) return String(value).slice(0, 240);
  const error = value as Error & {
    code?: unknown;
    status?: unknown;
    statusCode?: unknown;
    reason?: unknown;
    cause?: unknown;
  };
  const scalar = (item: unknown) =>
    typeof item === "string" || typeof item === "number" || typeof item === "boolean"
      ? String(item).slice(0, 100)
      : undefined;
  const cause = error.cause;
  const causeInfo =
    cause instanceof Error
      ? { name: cause.name, message: cause.message.slice(0, 120) }
      : cause && typeof cause === "object"
        ? Object.fromEntries(
            ["name", "message", "code", "status", "statusCode", "reason"].flatMap((key) => {
              const item = (cause as Record<string, unknown>)[key];
              const value = scalar(item);
              return value === undefined ? [] : [[key, value]];
            })
          )
        : scalar(cause);
  return JSON.stringify({
    name: error.name,
    message: error.message.slice(0, 120),
    code: scalar(error.code),
    status: scalar(error.status),
    statusCode: scalar(error.statusCode),
    reason: scalar(error.reason),
    cause: causeInfo,
    propertyNames: Object.keys(error).slice(0, 12),
  }).slice(0, 240);
}

const PHASE_TEXT: Record<Phase, string> = {
  idle: "",
  starting: "Connecting... allow the microphone if your phone asks.",
  listening: "Listening... speak now.",
  speaking: "Glory AI is speaking...",
  error: "",
};

export function VoiceAssistant({ role }: { role: string }) {
  const router = useRouter();
  const routerRef = useRef(router);
  const session = useRef<Session | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const sessionToken = useRef("");
  const userTurnCount = useRef(0);
  const lastUserTranscript = useRef("");
  const pendingApproval = useRef<PendingApproval | null>(null);
  const pendingWriteApproval = useRef<PendingWriteApproval | null>(null);\n  const pendingBroadcastApproval = useRef<PendingBroadcastApproval | null>(null);

  useEffect(() => {
    routerRef.current = router;
  }, [router]);

  const report = useCallback((requestId: string, stage: string, detail?: unknown) => {
    const message = typeof detail === "string" ? detail : detail instanceof Error ? detail.message : "";
    void fetch("/api/voice/diagnostic", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requestId,
        stage,
        detail: message.slice(0, 240),
      }),
      keepalive: true,
    }).catch(() => {});
  }, []);

  const stop = useCallback(async () => {
    const current = session.current;
    session.current = null;
    setPhase("idle");
    sessionToken.current = "";
    if (current) {
      try {
        await current.endSession();
      } catch {
        // already closed
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      const current = session.current;
      session.current = null;
      if (current) void current.endSession().catch(() => {});
    };
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    setError("");
    setLines([]);
    userTurnCount.current = 0;
    lastUserTranscript.current = "";
    pendingApproval.current = null;
    setPhase("starting");
    let diagnosticId = "not-created";

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("This browser cannot use the microphone here. Open the app in Chrome or Safari over https.");
      }

      try {
        const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
        probe.getTracks().forEach((track) => track.stop());
      } catch {
        throw new Error("The microphone is blocked. Tap the lock icon next to the web address, allow Microphone, then try again.");
      }

      const response = await fetch("/api/voice/session", { method: "POST" });
      const data = await response.json().catch(() => ({}));
      sessionToken.current = typeof data.sessionToken === "string" ? data.sessionToken : "";
      diagnosticId = typeof data.requestId === "string" ? data.requestId : "unavailable";
      if (!response.ok || !data.signedUrl || !data.sessionToken) {
        report(diagnosticId, "session_api_rejected", `HTTP ${response.status}: ${data.error || "missing session fields"}`);
        throw new Error(data.error || "Could not start the voice assistant.");
      }

      report(diagnosticId, "browser_sdk_start_requested", "Signed URL received; starting ElevenLabs WebSocket session.");
      const conversation = await Conversation.startSession({
        signedUrl: data.signedUrl,
        connectionType: "websocket",
        dynamicVariables: { session_token: data.sessionToken },
        clientTools: {
          open_page: ({ page }: { page?: unknown }) => {
            const href = resolveVoicePage(page, role, navItems);
            if (!href) return "That page is not available for this account. Your role may not have access.";
            routerRef.current.push(href);
            return "Navigation completed.";
          },
          prepare_payment: async (args: { payments: PaymentDraft[] }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No payment was prepared.";
            pendingWriteApproval.current = null;
            if (!Array.isArray(args.payments) || args.payments.length < 1 || args.payments.length > 20) {
              return "Provide between one and twenty payments. Nothing was prepared.";
            }
            try {
              const response = await fetch("/api/voice/prepare-payment", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify({ payments: args.payments }),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") {
                return "Payments were not prepared: " + (result.error || "The server rejected the request.");
              }
              pendingApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The payment details could not be validated. Nothing was prepared.";
            }
          },
          record_payment: async (args: { approvalToken: string }) => {
            const pending = pendingApproval.current;
            if (!pending || !args.approvalToken || args.approvalToken !== pending.token) {
              return "There is no matching prepared payment approval. Nothing was recorded.";
            }
            if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) {
              return "I did not receive a clear spoken yes after reading back the complete payment list. Nothing was recorded.";
            }
            if (!sessionToken.current) {
              pendingApproval.current = null;
              return "The secure voice session has expired. Nothing was recorded.";
            }
            // Clear locally before the request; the server independently enforces one-use consumption.
            pendingApproval.current = null;
            try {
              const response = await fetch("/api/voice/record-payment", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify({ approvalToken: args.approvalToken }),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) return "Payment was not recorded: " + (result.error || "The server rejected the request.");
              const lines = (result.payments || []).map((item: { student: string; class: string; amountText: string; receiptNo: string; balanceText: string }) =>
                item.student + ", " + item.class + ": " + item.amountText + ", receipt " + item.receiptNo + ", balance " + item.balanceText
              );
              return "Payment batch successfully recorded. " + lines.join(". ");
            } catch {
              return "The payment request could not be completed. Please check the Fees page before trying again.";
            }
          },
          work_hub_write: async (args: {
            action: "PREPARE_CREATE_TASK" | "PREPARE_UPDATE_TASK_STATUS" | "COMMIT_WORK_HUB";
            title?: string;
            notes?: string;
            priority?: "LOW" | "NORMAL" | "HIGH";
            dueDate?: string;
            projectName?: string;
            assignee?: string;
            status?: "TODO" | "DOING" | "DONE";
            approvalToken?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No Work Hub changes were made.";
            if (args.action === "COMMIT_WORK_HUB") {
              const pending = pendingWriteApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared Work Hub approval. Nothing was changed.";
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the task. Nothing was changed.";
              pendingWriteApproval.current = null;
              try {
                const response = await fetch("/api/voice/work-hub-write", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify({ action: "COMMIT_WORK_HUB", approvalToken: args.approvalToken }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.success) return "The Work Hub action was not completed: " + (result.error || "The server rejected it.");
                return result.message || "The approved Work Hub action was completed.";
              } catch {
                return "The Work Hub action could not be completed. Please check the Work Hub before trying again.";
              }
            }
            if (args.action !== "PREPARE_CREATE_TASK" && args.action !== "PREPARE_UPDATE_TASK_STATUS") return "Choose create task or update task status.";
            pendingWriteApproval.current = null;
            pendingApproval.current = null;
            try {
              const response = await fetch("/api/voice/work-hub-write", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") {
                const matches = Array.isArray(result.matches) ? " Matches: " + result.matches.map((item: { title: string; project: string; status: string }) => item.title + " (" + item.project + ", " + item.status + ")").join("; ") : "";
                return "The Work Hub action was not prepared: " + (result.error || "The server rejected the request.") + matches;
              }
              pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The Work Hub action could not be validated. Nothing was changed.";
            }
          },
          fee_invoice_admin: async (args: {
            action: "PREPARE_UPDATE_INVOICE" | "PREPARE_REVOKE_SCHOLARSHIP" | "COMMIT_UPDATE_INVOICE" | "COMMIT_REVOKE_SCHOLARSHIP";
            invoiceNumber?: string;
            studentName?: string;
            className?: string;
            description?: string;
            amount?: number;
            issuedAt?: string;
            dueDate?: string;
            reason?: string;
            approvalToken?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No fee record was changed.";
            const isCommit = args.action === "COMMIT_UPDATE_INVOICE" || args.action === "COMMIT_REVOKE_SCHOLARSHIP";
            if (isCommit) {
              const pending = pendingWriteApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared fee approval. Nothing was changed.";
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the fee action. Nothing was changed.";
              pendingWriteApproval.current = null;
            } else {
              pendingWriteApproval.current = null;
              pendingApproval.current = null;
            }
            try {
              const response = await fetch("/api/voice/fee-admin-write", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) return "The fee action was not completed: " + (result.error || "The server rejected the request.");
              if (isCommit) return result.message || "The approved fee action was completed.";
              if (!result.prepared || typeof result.approvalToken !== "string") return "The fee action was not prepared. Nothing was changed.";
              pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The fee action could not be completed. Please check the Fees page before retrying.";
            }
          },
          library_circulation: async (args: {
            action: "PREPARE_LOAN" | "PREPARE_RETURN" | "COMMIT_LOAN" | "COMMIT_RETURN";
            bookTitle?: string;
            author?: string;
            borrowerName?: string;
            dueDate?: string;
            approvalToken?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No library action was prepared or recorded.";
            const isCommit = args.action === "COMMIT_LOAN" || args.action === "COMMIT_RETURN";
            if (isCommit) {
              const pending = pendingWriteApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared library approval. Nothing was changed.";
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the library action. Nothing was changed.";
              pendingWriteApproval.current = null;
            } else {
              pendingWriteApproval.current = null;
              pendingApproval.current = null;
            }
            try {
              const response = await fetch("/api/voice/library-circulation", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) {
                const matches = Array.isArray(result.matches) ? " Possible matches: " + result.matches.map((m: {title?:string;author?:string;name?:string;role?:string;book?:string;borrower?:string}) => [m.title,m.author,m.name,m.role,m.book,m.borrower].filter(Boolean).join(" — ")).join("; ") : "";
                return "The library action was not completed: " + (result.error || "The server rejected the request.") + matches;
              }
              if (isCommit) return result.message || "The approved library action was completed.";
              if (!result.prepared || typeof result.approvalToken !== "string") return "The library action was not prepared. Nothing was changed.";
              pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The library action could not be completed. Please check the Library page before retrying.";
            }
          },
          school_broadcast: async (args: {
            action: "PREPARE" | "COMMIT";
            category?: "ANNOUNCEMENTS" | "EMERGENCY";
            title?: string;
            message?: string;
            recipientRoles?: Array<"ADMIN" | "TEACHER" | "STAFF" | "STUDENT" | "PARENT" | "LIBRARIAN" | "ACCOUNTANT" | "MANAGER" | "REGISTRAR">;
            approvalToken?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No announcement was sent.";
            if (args.action === "COMMIT") {
              const pending = pendingBroadcastApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared announcement approval. Nothing was sent.";
              if (!pending.readbackComplete) {
                pending.preparedAtUserTurn = userTurnCount.current;
                return "I have not yet verified that I read back the complete announcement, audience and recipient count. Please read those details aloud first, then ask for a fresh spoken yes. Nothing was sent.";
              }
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the complete announcement and audience. Nothing was sent.";
              pendingBroadcastApproval.current = null;
              try {
                const response = await fetch("/api/voice/school-broadcast", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify({ action: "COMMIT", approvalToken: args.approvalToken }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok) return "The announcement could not be confirmed as sent. Check the Notifications page before retrying: " + (result.error || "The server rejected the request.");
                return result.message || "The approved announcement was sent.";
              } catch {
                return "The announcement status is unknown. Check the Notifications page before retrying.";
              }
            }
            if (args.action !== "PREPARE") return "Choose prepare or commit.";
            pendingBroadcastApproval.current = null;
            try {
              const response = await fetch("/api/voice/school-broadcast", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) return "The school announcement was not prepared: " + (result.error || "The server rejected it.");
              if (!result.prepared || typeof result.approvalToken !== "string" || !result.readback) return "The announcement was not prepared. Nothing was sent.";
              const roleLabels: Record<string, string> = {
                ADMIN: "administrators", TEACHER: "teachers", STAFF: "staff",
                STUDENT: "students", PARENT: "parents", LIBRARIAN: "librarians",
                ACCOUNTANT: "accountants", MANAGER: "managers", REGISTRAR: "registrars",
              };
              const audience = Array.isArray(result.readback.recipientRoles)
                ? result.readback.recipientRoles.map((role: string) => roleLabels[role] || role)
                : [];
              const terms = [
                result.readback.category === "EMERGENCY" ? "emergency alert" : "announcement",
                String(result.readback.title || ""),
                String(result.readback.message || ""),
                ...audience,
                String(result.readback.recipientCount ?? ""),
              ].map(normalizeVoiceText).filter(Boolean);
              pendingBroadcastApproval.current = {
                token: result.approvalToken,
                preparedAtUserTurn: userTurnCount.current,
                readbackTerms: terms,
                readbackText: "",
                readbackComplete: false,
              };
              return JSON.stringify({
                readback: result.readback,
                confirmationInstruction: "Read the exact category, title, complete message, every recipient group and the total active recipient count aloud. Wait for the user's next spoken turn. Only a separate clear yes after this full readback authorises COMMIT. Never send before that yes.",
                approvalToken: result.approvalToken,
              });
            } catch {
              return "The announcement could not be prepared. Nothing was sent.";
            }
          },
          scholarship_report: async (args: {
            className?: string;
            termName?: string;
            academicYear?: string;
            page?: number;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. The scholarship register was not retrieved.";
            try {
              const response = await fetch("/api/voice/scholarship-report", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok) return "The scholarship register could not be retrieved: " + (result.error || "The server rejected the request.");
              return JSON.stringify(result);
            } catch {
              return "The scholarship register could not be retrieved. No records were changed.";
            }
          },
          fee_admin_write: async (args: {
            action: "PREPARE_SCHOLARSHIP" | "COMMIT_SCHOLARSHIP";
            studentName?: string;
            className?: string;
            invoiceNumber?: string;
            reason?: string;
            approvalToken?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No scholarship action was prepared or recorded.";
            if (args.action === "COMMIT_SCHOLARSHIP") {
              const pending = pendingWriteApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared scholarship approval. Nothing was changed.";
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the scholarship. Nothing was changed.";
              pendingWriteApproval.current = null;
              try {
                const response = await fetch("/api/voice/scholarship-write", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify({ action: "COMMIT_SCHOLARSHIP", approvalToken: args.approvalToken }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.success) return "The scholarship was not granted: " + (result.error || "The server rejected the request.");
                return result.message || "The approved scholarship waiver was recorded.";
              } catch {
                return "The scholarship request could not be completed. Please check the Fees page before trying again.";
              }
            }
            if (args.action !== "PREPARE_SCHOLARSHIP") return "Choose prepare scholarship or commit scholarship.";
            pendingWriteApproval.current = null;
            pendingApproval.current = null;
            try {
              const response = await fetch("/api/voice/scholarship-write", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") {
                const matches = Array.isArray(result.matches) ? " Matches: " + result.matches.map((item: { name: string; class: string; admissionNo: string }) => item.name + " (" + item.class + ", " + item.admissionNo + ")").join("; ") : "";
                return "The scholarship was not prepared: " + (result.error || "The server rejected the request.") + matches;
              }
              pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The scholarship details could not be validated. Nothing was changed.";
            }
          },
          approved_write: async (args: {
            action: "PREPARE_ATTENDANCE" | "PREPARE_STAFF_ATTENDANCE" | "PREPARE_RESULTS" | "PREPARE_ADMISSION" | "PREPARE_EXAM_PAYMENT" | "COMMIT" | "COMMIT_ADMISSION" | "COMMIT_EXAM_PAYMENT";
            className?: string;
            date?: string;
            examName?: string;
            entries?: { admissionNo?: string; staffNo?: string; subjectName?: string; status?: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "HALF_DAY"; score?: number; checkIn?: string; checkOut?: string; note?: string; remark?: string }[];
            approvalToken?: string;
            exam?: "WAEC" | "NECO" | "BECE" | "PRIMARY" | "NAPPS"; year?: string; candidateName?: string; examNumber?: string; installment?: 1 | 2 | 3; amount?: number;
            firstName?: string; lastName?: string; otherName?: string; gender?: "MALE" | "FEMALE" | "OTHER"; dateOfBirth?: string; parentName?: string; parentPhone?: string; parentEmail?: string; address?: string; admissionNo?: string;
          }) => {
            if (!sessionToken.current) return "The secure voice session has expired. No changes were made.";
            if (args.action === "COMMIT" || args.action === "COMMIT_ADMISSION" || args.action === "COMMIT_EXAM_PAYMENT") {
              const pending = pendingWriteApproval.current;
              if (!pending || !args.approvalToken || args.approvalToken !== pending.token) return "There is no matching prepared approval. Nothing was changed.";
              if (userTurnCount.current <= pending.preparedAtUserTurn || !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) return "I did not receive a clear spoken yes after reading back the full action. Nothing was changed.";
              pendingWriteApproval.current = null;
              try {
                const isAdmission = args.action === "COMMIT_ADMISSION";
                const isExamPayment = args.action === "COMMIT_EXAM_PAYMENT";
                const response = await fetch(isAdmission ? "/api/voice/admissions" : isExamPayment ? "/api/voice/exam-payment-write" : "/api/voice/approved-write", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify(isAdmission ? { action: "COMMIT_ADMISSION", approvalToken: args.approvalToken } : isExamPayment ? { action: "COMMIT_EXAM_PAYMENT", approvalToken: args.approvalToken } : { action: "COMMIT", approvalToken: args.approvalToken }),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.success) return "The action was not completed: " + (result.error || "The server rejected it.");
                return result.message || "The approved School Hub action was completed.";
              } catch {
                return "The approved action could not be completed. Please check the relevant School Hub register before trying again.";
              }
            }
            if (args.action === "PREPARE_ADMISSION") {
              pendingWriteApproval.current = null;
              pendingApproval.current = null;
              try {
                const response = await fetch("/api/voice/admissions", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify(args),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") return "Admission was not prepared: " + (result.error || "The server rejected the request.");
                pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
                return JSON.stringify(result);
              } catch {
                return "The admission details could not be validated. Nothing was saved.";
              }
            }
            if (args.action === "PREPARE_EXAM_PAYMENT") {
              pendingWriteApproval.current = null;
              pendingApproval.current = null;
              try {
                const response = await fetch("/api/voice/exam-payment-write", {
                  method: "POST",
                  headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                  body: JSON.stringify(args),
                });
                const result = await response.json().catch(() => ({}));
                if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") return "Examination payment was not prepared: " + (result.error || "The server rejected the request.") + (result.matches ? " Matches: " + result.matches.map((item: {candidateName:string;className?:string|null;examNumber?:string|null}) => item.candidateName + " " + (item.className || "") + " " + (item.examNumber || "")).join("; ") : "");
                pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
                return JSON.stringify(result);
              } catch {
                return "The examination payment could not be validated. Nothing was recorded.";
              }
            }
            if (args.action !== "PREPARE_ATTENDANCE" && args.action !== "PREPARE_STAFF_ATTENDANCE" && args.action !== "PREPARE_RESULTS") return "Choose a student admission, student attendance, staff attendance or examination-results preparation action.";
            if ((args.action !== "PREPARE_STAFF_ATTENDANCE" && !args.className) || !Array.isArray(args.entries) || args.entries.length === 0) return "The required class/staff register and complete entries are required. Nothing was prepared.";
            pendingWriteApproval.current = null;
            pendingApproval.current = null;
            try {
              const response = await fetch("/api/voice/approved-write", {
                method: "POST",
                headers: { "content-type": "application/json", "x-voice-session": sessionToken.current },
                body: JSON.stringify(args),
              });
              const result = await response.json().catch(() => ({}));
              if (!response.ok || !result.prepared || typeof result.approvalToken !== "string") return "Nothing was prepared: " + (result.error || "The server rejected the request.");
              pendingWriteApproval.current = { token: result.approvalToken, preparedAtUserTurn: userTurnCount.current };
              return JSON.stringify(result);
            } catch {
              return "The details could not be validated. Nothing was prepared.";
            }
          },
        },
        onModeChange: ({ mode }) => {
          report(diagnosticId, "browser_mode_changed", mode);
          setPhase(mode === "speaking" ? "speaking" : "listening");
        },
        onMessage: (message) => {
          const who = message.role === "user" ? "you" : "assistant";
          if (message.role === "user") {
            userTurnCount.current += 1;
            lastUserTranscript.current = message.message.trim().toLowerCase().replace(/[.!?]/g, "").replace(/\s+/g, " ");
            const pending = pendingApproval.current;
            if (pending && userTurnCount.current > pending.preparedAtUserTurn && !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) pendingApproval.current = null;
            const pendingWrite = pendingWriteApproval.current;
            if (pendingWrite && userTurnCount.current > pendingWrite.preparedAtUserTurn && !EXACT_AFFIRMATIVES.has(lastUserTranscript.current)) pendingWriteApproval.current = null;
          }
          if (message.role === "assistant") {
            const pendingBroadcast = pendingBroadcastApproval.current;
            if (pendingBroadcast && !pendingBroadcast.readbackComplete) {
              pendingBroadcast.readbackText = normalizeVoiceText(pendingBroadcast.readbackText + " " + message.message);
              pendingBroadcast.readbackComplete = pendingBroadcast.readbackTerms.every((term) => pendingBroadcast.readbackText.includes(term));
            }
          }
          setLines((previous) => [...previous, { who, text: message.message } as Line].slice(-6));
        },
        onError: (message) => {
          report(diagnosticId, "browser_sdk_error", message || "unknown SDK error");
          setError(message || "The voice connection had a problem.");
          setPhase("error");
        },
        onDisconnect: (details) => {
          const disconnectDetail = `disconnect reason: ${details.reason}`;
          report(diagnosticId, "browser_sdk_disconnected", disconnectDetail);
          session.current = null;
          sessionToken.current = "";
          if (details.reason === "error") {
            setError("The voice connection was lost. Please try again.");
            setPhase("error");
          } else {
            setPhase("idle");
          }
        },
      });

      session.current = conversation;
      report(diagnosticId, "browser_sdk_session_started", "ElevenLabs SDK startSession resolved.");
      setPhase("listening");
    } catch (caught) {
      const message = describeConnectionError(caught);
      report(diagnosticId, "browser_sdk_start_failed", message);
      session.current = null;
      setError(caught instanceof Error ? caught.message : "Could not start the voice assistant.");
      setPhase("error");
    }
  }, [role, report]);

  const active = phase === "starting" || phase === "listening" || phase === "speaking";

  return (
    <div className="fixed bottom-4 left-4 z-50 flex max-w-[calc(100vw-2rem)] flex-col items-start gap-2 print:hidden">
      {(active || phase === "error") && (
        <div className="w-72 max-w-full rounded-lg border border-border bg-card p-3 text-xs text-navy shadow-lg">
          {phase === "error" ? <p className="font-medium text-red-700">{error}</p> : <p className="font-medium">{PHASE_TEXT[phase]}</p>}
          {lines.length > 0 && (
            <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto">
              {lines.map((line, index) => (
                <li key={index}>
                  <span className="font-semibold">{line.who === "you" ? "You: " : "Glory AI: "}</span>
                  {line.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {active ? (
        <button type="button" onClick={stop} className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-navy shadow-lg">
          {phase === "starting" ? <MicOff className="h-4 w-4" /> : <X className="h-4 w-4" />}
          Stop Glory AI
        </button>
      ) : (
        <button type="button" onClick={start} className="flex items-center gap-2 rounded-full bg-navy px-4 py-2 text-sm font-medium text-ivory shadow-lg">
          <Mic className="h-4 w-4" />
          {phase === "error" ? "Try Glory AI again" : "Glory AI"}
        </button>
      )}
    </div>
  );
}
