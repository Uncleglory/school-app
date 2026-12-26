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
