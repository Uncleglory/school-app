import { db } from "@/lib/db";

const DEFAULT_MONTHLY_BUDGET_KOBO = 500_000;
const DEFAULT_COST_PER_SEGMENT_KOBO = 600;

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(value || "", 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function getSmsBudgetConfig(env: Record<string, string | undefined> = process.env) {
  return {
    monthlyBudgetKobo: positiveInteger(env.SMS_MONTHLY_BUDGET_KOBO, DEFAULT_MONTHLY_BUDGET_KOBO),
    costPerSegmentKobo: positiveInteger(
      env.SMS_BUDGET_COST_PER_SEGMENT_KOBO,
      DEFAULT_COST_PER_SEGMENT_KOBO,
    ),
  };
}

const GSM_BASIC = "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";
const GSM_EXTENSION = new Set(["^", "{", "}", "\\", "[", "~", "]", "|", "€"]);

export function estimateSmsSegments(message: string): number {
  let gsmSeptets = 0;
  let isGsm = true;
  for (const character of message) {
    if (GSM_BASIC.includes(character)) gsmSeptets += 1;
    else if (GSM_EXTENSION.has(character)) gsmSeptets += 2;
    else {
      isGsm = false;
      break;
    }
  }
  if (isGsm) return Math.max(1, gsmSeptets <= 160 ? 1 : Math.ceil(gsmSeptets / 153));
  const utf16Units = message.length;
  return Math.max(1, utf16Units <= 70 ? 1 : Math.ceil(utf16Units / 67));
}

function nigeriaMonthKey(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Lagos",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  if (!year || !month) throw new Error("Unable to determine the Nigeria SMS budget month.");
  return `${year}-${month}`;
}

/** Start of the current Nigeria-local calendar month as a UTC Date instant. */
export function getNigeriaMonthStart(now = new Date()): Date {
  return new Date(`${nigeriaMonthKey(now)}-01T00:00:00+01:00`);
}

export type SmsBudgetReservation =
  | { allowed: true; month: string; reservedKobo: number; remainingKobo: number; budgetKobo: number }
  | { allowed: false; month: string; requiredKobo: number; remainingKobo: number; budgetKobo: number };

/**
 * Atomically reserves the estimated cost before contacting an SMS provider.
 * Reservations are intentionally not refunded after a provider attempt: a timeout
 * can be ambiguous, and releasing it could permit a duplicate paid send to overspend.
 */
export async function reserveSmsBudget(
  recipientCount: number,
  segmentsPerRecipient: number,
): Promise<SmsBudgetReservation> {
  const { monthlyBudgetKobo, costPerSegmentKobo } = getSmsBudgetConfig();
  const count = Math.max(0, Math.floor(recipientCount));
  const segments = Math.max(1, Math.floor(segmentsPerRecipient));
  const requiredKobo = count * segments * costPerSegmentKobo;
  const month = nigeriaMonthKey();

  if (!Number.isSafeInteger(requiredKobo) || requiredKobo <= 0) {
    return { allowed: false, month, requiredKobo, remainingKobo: 0, budgetKobo: monthlyBudgetKobo };
  }
  if (requiredKobo > monthlyBudgetKobo) {
    const current = await db.smsBudgetUsage.findUnique({ where: { month }, select: { reservedKobo: true } });
    return {
      allowed: false,
      month,
      requiredKobo,
      remainingKobo: Math.max(0, monthlyBudgetKobo - (current?.reservedKobo || 0)),
      budgetKobo: monthlyBudgetKobo,
    };
  }

  // Upsert creates the month row once; the conditional update is the concurrency
  // gate. PostgreSQL applies the predicate and increment atomically.
  await db.smsBudgetUsage.upsert({
    where: { month },
    create: { month, reservedKobo: 0 },
    update: {},
    select: { month: true },
  });
  const reservation = await db.smsBudgetUsage.updateMany({
    where: { month, reservedKobo: { lte: monthlyBudgetKobo - requiredKobo } },
    data: { reservedKobo: { increment: requiredKobo } },
  });
  const current = await db.smsBudgetUsage.findUnique({
    where: { month },
    select: { reservedKobo: true },
  });
  const totalReservedKobo = current?.reservedKobo || 0;
  if (reservation.count !== 1) {
    return {
      allowed: false,
      month,
      requiredKobo,
      remainingKobo: Math.max(0, monthlyBudgetKobo - totalReservedKobo),
      budgetKobo: monthlyBudgetKobo,
    };
  }
  return {
    allowed: true,
    month,
    reservedKobo: requiredKobo,
    remainingKobo: Math.max(0, monthlyBudgetKobo - totalReservedKobo),
    budgetKobo: monthlyBudgetKobo,
  };
}

export async function getSmsBudgetSnapshot() {
  const { monthlyBudgetKobo, costPerSegmentKobo } = getSmsBudgetConfig();
  const month = nigeriaMonthKey();
  const current = await db.smsBudgetUsage.findUnique({
    where: { month },
    select: { reservedKobo: true },
  });
  const reservedKobo = current?.reservedKobo || 0;
  return {
    month,
    budgetKobo: monthlyBudgetKobo,
    costPerSegmentKobo,
    reservedKobo,
    remainingKobo: Math.max(0, monthlyBudgetKobo - reservedKobo),
    exhausted: reservedKobo >= monthlyBudgetKobo,
  };
}
