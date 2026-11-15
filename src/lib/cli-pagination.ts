export function parsePagination(searchParams: URLSearchParams) {
  const pageRaw = searchParams.get("page") ?? "1";
  const pageSizeRaw = searchParams.get("pageSize") ?? "20";
  if (!/^\\d+$/.test(pageRaw) || !/^\\d+$/.test(pageSizeRaw)) return null;

  const page = Number(pageRaw);
  const pageSize = Number(pageSizeRaw);
  if (!Number.isSafeInteger(page) || page < 1 ||
      !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 50) {
    return null;
  }

  const skip = (page - 1) * pageSize;
  if (!Number.isSafeInteger(skip)) return null;
  return { page, pageSize, skip, take: pageSize };
}
