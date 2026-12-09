type Page<T> = { results?: T[] };

/** Read a bounded number of pages, stopping when a provider returns a short page. */
export async function readPages<T>(
  pageSize: number,
  fetchPage: (page: number) => Promise<Page<T>>,
  options: { maxPages?: number; pacingMs?: number } = {},
) {
  const maxPages = Math.max(1, Math.min(5, Math.floor(options.maxPages ?? 3)));
  const pacingMs = Math.max(0, options.pacingMs ?? 150);
  const first = await fetchPage(1);
  const results = [...(first.results || [])];
  let pages = 1;
  let failedPages = 0;
  while (pages < maxPages && results.length >= pages * pageSize) {
    if (pacingMs) await new Promise(resolve => setTimeout(resolve, pacingMs));
    try {
      const next = await fetchPage(pages + 1);
      pages++;
      const nextResults = next.results || [];
      results.push(...nextResults);
      if (nextResults.length < pageSize) break;
    } catch {
      failedPages++;
      break;
    }
  }
  return { results, pages, failedPages };
}
