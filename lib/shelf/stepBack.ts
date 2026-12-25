/** How long a record stays out of the shelf with nobody touching the page. */
export const STEP_BACK_AFTER_SECONDS = 20;

export function followBack(_now: unknown): string | undefined {
  return undefined;
}

export function whenIdle(_page: EventTarget, _seconds: number, _then: () => void): () => void {
  return () => {};
}
