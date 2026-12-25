import { ScanProgress } from '../types';

export interface ScanStep {
  label: string;
  detail?: string;
  state: 'done' | 'active' | 'waiting';
}

export function scanSteps(_progress: ScanProgress): ScanStep[] {
  return [];
}
