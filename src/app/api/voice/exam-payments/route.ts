import { NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { authorizeVoiceRequest, VOICE_FEE_ROLES } from "@/lib/voice-agent";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  exam: z.enum(["WAEC", "NECO", "BECE", "PRIMARY", "NAPPS"]).default("NECO"),
  year: z.string().regex(/^\\d{4}$/).optional(),
  status: z.enum(["ALL", "PAID", "PART_PAID", "UNPAID"]).default("ALL"),
  page: z.coerce.number().int().min(1).max(100).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});

type Status = "PAID" | "PART_PAID" | "UNPAID";

export async function POST(req: Request) {
  const gate = await authorizeVoiceRequest(req, VOICE_FEE_ROLES);
  if ("error" in gate) return gate.error;

  const parsed = querySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Choose a valid examination, four-digit year, payment status and page." },
      { status: 400 }
    );
  }

  const { exam, status, page, pageSize } = parsed.data;
  const latest = parsed.data.year
    ? null
    : await db.examRegistration.findFirst({
        where: { exam },
        orderBy: { examYear: "desc" },
        select: { examYear: true },
      });
  const year = parsed.data.year ?? latest?.examYear ?? String(new Date().getFullYear() + 1);

  const registrations = await db.examRegistration.findMany({
    where: { exam, examYear: year },
    select: {
      candidateName: true,
      className: true,
      amountDue: true,
      paid1: true,
      paid1At: true,
      paid2: true,
      paid2At: true,
      paid3: true,
      paid3At: true,
    },
    orderBy: [{ className: "asc" }, { candidateName: "asc" }],
  });

  const rows = registrations.map((item) => {
    const paid1 = item.paid1.toNumber();
    const paid2 = item.paid2.toNumber();
    const paid3 = item.paid3.toNumber();
    const amountDue = item.amountDue.toNumber();
    const amountPaid = paid1 + paid2 + paid3;
    const balance = Math.max(amountDue - amountPaid, 0);
    const paymentStatus: Status =
      amountPaid <= 0 ? "UNPAID" : amountDue > 0 && amountPaid >= amountDue ? "PAID" : "PART_PAID";
    return {
      name: item.candidateName,
      className: item.className ?? "Class not recorded",
      amountDue,
      amountPaid,
      balance,
      paid1,
      paid1At: item.paid1At?.toISOString() ?? null,
      paid2,
      paid2At: item.paid2At?.toISOString() ?? null,
      paid3,
      paid3At: item.paid3At?.toISOString() ?? null,
      status: paymentStatus,
    };
  });

  const summary = rows.reduce(
    (total, row) => {
      total.candidates += 1;
      total.amountDue += row.amountDue;
      total.amountPaid += row.amountPaid;
      total.balance += row.balance;
      total[row.status === "PAID" ? "fullyPaid" : row.status === "PART_PAID" ? "partPaid" : "unpaid"] += 1;
      return total;
    },
    { candidates: 0, fullyPaid: 0, partPaid: 0, unpaid: 0, amountDue: 0, amountPaid: 0, balance: 0 }
  );

  const filtered = status === "ALL" ? rows : rows.filter((row) => row.status === status);
  const start = (page - 1) * pageSize;
  const selected = filtered.slice(start, start + pageSize);

  return NextResponse.json({
    exam,
    year,
    statusFilter: status,
    summary,
    resultCount: filtered.length,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
    hasMore: start + selected.length < filtered.length,
    candidates: selected,
    readOnly: true,
    message:
      "Payment status is calculated from the three recorded instalments. PAID means the full registered amount is paid; PART_PAID means some but not all is paid; UNPAID means no payment is recorded. Summary totals cover every registration for this examination and year, while candidates contains only the requested status and page.",
  });
}
