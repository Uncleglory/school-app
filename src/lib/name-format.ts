/** Normalize every personal name before it is persisted. */
export function uppercaseName(value: string): string {
  return value.trim().toUpperCase();
}

export function uppercaseOptionalName(value?: string | null): string | null {
  const normalized = value?.trim().toUpperCase();
  return normalized || null;
}
