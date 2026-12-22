import { apiFetch } from '../lib/apiFetch';
import { UploadRejectedError } from '../lib/uploadQueue';
import type { AddCapturesResult, CaptureItem, CaptureTray, SearchResultGroup } from '../types';

export type CaptureAction =
  | { action: 'choose'; group: SearchResultGroup }
  | { action: 'not_this_one' }
  | { action: 'retry' };

/** Sending the same photo again can't fix these: bad image, tray full, too large. */
const REFUSED = [400, 409, 413];

async function errorMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `Request failed (${res.status})`;
}

async function request<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await apiFetch(url, {
    method,
    ...(body !== undefined && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  if (!res.ok) {
    const message = await errorMessage(res);
    throw REFUSED.includes(res.status) ? new UploadRejectedError(message) : new Error(message);
  }
  return (await res.json()) as T;
}

/** The id makes this safe to repeat: the server keeps one copy however often it's sent. */
export async function uploadCapture(id: string, photo: string): Promise<void> {
  await request('/api/captures', 'POST', { id, photo });
}

export function getCaptures(): Promise<CaptureTray> {
  return request('/api/captures', 'GET');
}

export function updateCapture(id: string, change: CaptureAction): Promise<CaptureItem> {
  return request(`/api/captures/${id}`, 'PATCH', change);
}

export function addCaptures(ids: string[]): Promise<AddCapturesResult> {
  return request('/api/captures/add', 'POST', { ids });
}

export async function discardCapture(id: string): Promise<void> {
  await request(`/api/captures/${id}`, 'DELETE');
}
