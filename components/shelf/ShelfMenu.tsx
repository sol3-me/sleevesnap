import { useRef } from 'react';
import type { ShelfSettings } from '../../lib/shelf/settings';
import { Icons } from '../Icons';

const ROW = 'flex min-h-13 w-full items-center gap-4 rounded-xl px-3 text-left text-base font-medium text-white active:bg-white/10';

interface ShelfMenuProps {
  shelf: ShelfSettings;
  change: (update: Partial<ShelfSettings>) => void;
  onCustomise: () => void;
  /** How the button that opens it looks. */
  className: string;
}

/** The shelf's buttons on a phone, where there's no hover text to say what an icon does. */
export function ShelfMenu({ shelf, change, onCustomise, className }: ShelfMenuProps) {
  const sheetRef = useRef<HTMLDialogElement>(null);
  const close = () => sheetRef.current?.close();
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        className={`px-4 text-sm font-semibold ${className}`}
        onClick={() => sheetRef.current?.showModal()}
      >
        Options
      </button>
      {/* At the bottom, so you can watch the shelf change. */}
      <dialog
        ref={sheetRef}
        aria-label="Shelf options"
        className="mx-auto mb-0 mt-auto w-full max-w-md rounded-t-3xl border border-b-0 border-white/10 bg-vinyl-800 text-white backdrop:bg-black/30"
        // The padding is on the inside, so only a tap outside lands on the dialog itself.
        onClick={(event: { target: EventTarget; currentTarget: EventTarget }) => event.target === event.currentTarget && close()}
      >
        <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="mb-1 flex items-center justify-between pl-3">
            <h3 className="text-lg font-semibold">Shelf options</h3>
            <button type="button" className="btn-small btn-quiet" onClick={close}>
              Done
            </button>
          </div>
          <SwitchRow label="Dividers" icon={<Icons.Divider />} isOn={shelf.dividers} onChange={(dividers) => change({ dividers })} />
          <SwitchRow
            label="Decorations"
            icon={<Icons.Plant />}
            isOn={shelf.decorations}
            onChange={(decorations) => change({ decorations })}
          />
          <button
            type="button"
            className={ROW}
            onClick={() => {
              close();
              change({ expanded: !shelf.expanded });
            }}
          >
            {shelf.expanded ? <Icons.Contract /> : <Icons.Expand />}
            {shelf.expanded ? 'Make the shelf smaller' : 'Make the shelf bigger'}
          </button>
          <button
            type="button"
            className={ROW}
            onClick={() => {
              close();
              onCustomise();
            }}
          >
            <Icons.Pencil />
            Customise your shelf
          </button>
        </div>
      </dialog>
    </>
  );
}

function SwitchRow({ label, icon, isOn, onChange }: { label: string; icon: any; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={isOn} className={ROW} onClick={() => onChange(!isOn)}>
      {icon}
      <span className="flex-1">{label}</span>
      <span aria-hidden="true" className={`text-sm ${isOn ? 'text-white' : 'text-gray-400'}`}>
        {isOn ? 'On' : 'Off'}
      </span>
      <span aria-hidden="true" className={`flex h-6 w-10 rounded-full p-0.5 transition-colors ${isOn ? 'bg-vinyl-accent' : 'bg-vinyl-600'}`}>
        <span className={`h-5 w-5 rounded-full bg-white transition-transform ${isOn ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}
