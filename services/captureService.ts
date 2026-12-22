import type { AddCapturesResult, CaptureItem, CaptureTray, SearchResultGroup } from '../types';

export type CaptureAction =
  | { action: 'choose'; group: SearchResultGroup }
  | { action: 'not_this_one' }
  | { action: 'retry' };

export async function uploadCapture(_id: string, _photo: string): Promise<void> {}

export async function getCaptures(): Promise<CaptureTray> {
  return { items: [], isRunning: false };
}

export async function updateCapture(_id: string, _change: CaptureAction): Promise<CaptureItem | undefined> {
  return undefined;
}

export async function addCaptures(_ids: string[]): Promise<AddCapturesResult> {
  return { added: [], alreadyOwned: [], skipped: [] };
}

export async function discardCapture(_id: string): Promise<void> {}
