// Oldest debt first: a payment clears earlier terms before later ones.
export type OwedItem = {
  invoiceId: string;
  termStart: string; // ISO date, "" when the invoice has no term
  issuedAt: string;
  balance: number;
};

export function oldestFirst<T extends OwedItem>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => a.termStart.localeCompare(b.termStart) || a.issuedAt.localeCompare(b.issuedAt)
  );
}

export function allocatePayment<T extends OwedItem>(items: T[], amount: number) {
  let leftKobo = Math.round(amount * 100);
  const parts: { item: T; pay: number }[] = [];
  for (const item of oldestFirst(items)) {
    const balanceKobo = Math.round(item.balance * 100);
    if (balanceKobo <= 0 || leftKobo <= 0) continue;
    const payKobo = Math.min(balanceKobo, leftKobo);
    leftKobo -= payKobo;
    parts.push({ item, pay: payKobo / 100 });
  }
  return { parts, extra: leftKobo / 100 };
}

export type RegisterInvoice = {
  termId: string | null;
  termStart: string;
  amount: number;
  paid: number;
  waived: boolean;
  payments: { amount: number; paidAt: string }[];
};

// One student's row for a term: what was owed from earlier terms when it began,
// the 1st, 2nd and 3rd (and later) instalments paid during it, and what is left.
export function registerRow(
  invoices: RegisterInvoice[],
  terms: { id: string; start: string; end: string }[],
  termId: string
) {
  const index = terms.findIndex((t) => t.id === termId);
  const dayAfter = (iso: string) => new Date(new Date(iso).getTime() + 86400000).toISOString();
  // A term's payment window opens when the one before it closes, so holiday money counts.
  const from = index > 0 ? dayAfter(terms[index - 1].end) : (terms[index]?.start ?? "");
  const to = index >= 0 && index < terms.length - 1 ? dayAfter(terms[index].end) : "9999";
  const start = terms[index]?.start ?? "";
  const kobo = (n: number) => Math.round(n * 100);
  let broughtForward = 0;
  let fee = 0;
  const byTime = new Map<string, number>();
  for (const inv of invoices) {
    const earlier = inv.termId !== termId && inv.termStart < start;
    if (!inv.waived) {
      const balance = Math.max(0, kobo(inv.amount) - kobo(inv.paid));
      if (inv.termId === termId) fee += kobo(inv.amount);
      else if (earlier) {
        // Add back money paid from this term on, to get the balance it opened with.
        const since = inv.payments.filter((p) => p.paidAt >= from);
        broughtForward += balance + since.reduce((n, p) => n + kobo(p.amount), 0);
      }
    }
    if (inv.termId !== termId && !earlier) continue;
    for (const p of inv.payments) {
      if (p.paidAt < from || p.paidAt >= to) continue;
      // One payment split across terms is saved as several rows in the same minute.
      const key = p.paidAt.slice(0, 16);
      byTime.set(key, (byTime.get(key) ?? 0) + kobo(p.amount));
    }
  }
  const paid = Array.from(byTime).sort(([a], [b]) => a.localeCompare(b)).map(([, v]) => v);
  const total = paid.reduce((a, b) => a + b, 0);
  const termOwing = invoices
    .filter((inv) => inv.termId === termId && !inv.waived)
    .reduce((n, inv) => n + Math.max(0, kobo(inv.amount) - kobo(inv.paid)), 0);
  return {
    termOwing: termOwing / 100,
    broughtForward: broughtForward / 100,
    fee: fee / 100,
    first: (paid[0] ?? 0) / 100,
    second: (paid[1] ?? 0) / 100,
    third: paid.slice(2).reduce((a, b) => a + b, 0) / 100,
    total: total / 100,
    balance: Math.max(0, broughtForward + fee - total) / 100,
  };
}
