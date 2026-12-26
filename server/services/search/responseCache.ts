export interface ResponseCache {
  load<T>(url: string, keepMs: number, fetchIt: () => Promise<T>): Promise<T>;
}

export function createResponseCache(_options: { maxResponses?: number; now?: () => number } = {}): ResponseCache {
  return { load: (_url, _keepMs, fetchIt) => fetchIt() };
}
