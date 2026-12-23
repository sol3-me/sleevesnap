/**
 * fetch wrapper for the app's own API: attaches the signed-in user's Firebase
 * ID token as a bearer token. The token getter is injected (from the Firebase
 * auth module at app boot, from fakes in tests) so this file stays free of
 * Firebase imports.
 */

export type ApiTokenGetter = () => Promise<string | null>;

let getToken: ApiTokenGetter = async () => null;

export function setApiTokenGetter(getter: ApiTokenGetter): void {
  getToken = getter;
}

type ApiHandler = (input: string, init?: RequestInit) => Promise<Response>;

let handler: ApiHandler | null = null;

/** Answers every API call here instead of on the server. Used by the demo. */
export function setApiHandler(next: ApiHandler | null): void {
  handler = next;
}

export async function apiFetch(input: string, init?: RequestInit): Promise<Response> {
  if (handler) return handler(input, init);

  const token = await getToken();
  if (!token) {
    return fetch(input, init);
  }

  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  return fetch(input, { ...init, headers });
}
