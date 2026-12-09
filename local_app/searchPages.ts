type Page<T> = { results?: T[] };

/** Read page two only when the provider filled page one; keep page one on errors. */
export async function readSecondPage<T>(pageSize: number, fetchPage: (page: number) => Promise<Page<T>>) {
  const first = await fetchPage(1);
  const results = [...(first.results || [])];
  let pages = 1;
  let failedPages = 0;
  if (results.length >= pageSize) {
    try {
      const second = await fetchPage(2);
      results.push(...(second.results || []));
      pages++;
    } catch {
      failedPages++;
    }
  }
  return { results, pages, failedPages };
}
