import { scanSteps } from '../lib/scanProgress';
import { ScanProgress } from '../types';

/** What a scan has done, is doing and will do next. */
export function ScanSteps({ progress }: { progress: ScanProgress }) {
  return (
    <ol role="status" className="flex flex-col gap-3">
      {scanSteps(progress).map(({ label, detail, state }) => (
        <li key={label} aria-current={state === 'active' ? 'step' : undefined} className="flex gap-3">
          <span aria-hidden="true" className="flex h-6 w-5 shrink-0 items-center justify-center">
            {state === 'done' && <span className="font-bold text-green-400">✓</span>}
            {state === 'active' && (
              <span className="h-5 w-5 animate-spin rounded-full border-2 border-vinyl-accent border-t-transparent" />
            )}
            {state === 'waiting' && <span className="h-2 w-2 rounded-full bg-white/30" />}
          </span>
          <div className="min-w-0">
            <p className={state === 'active' ? 'font-bold text-white' : state === 'done' ? 'text-gray-300' : 'text-gray-400'}>
              {label}
              {state === 'done' && <span className="sr-only">, done</span>}
            </p>
            {detail && <p className="line-clamp-2 text-sm text-gray-300">{detail}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
