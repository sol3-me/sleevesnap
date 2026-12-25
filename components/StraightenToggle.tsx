interface StraightenToggleProps {
  isOn: boolean;
  onChange: (isOn: boolean) => void;
  /** Where it sits in the camera view, clear of the frame and its hint. */
  position?: string;
}

/** A switch over the camera view: whether photos are squared up to the sleeve. */
export function StraightenToggle({
  isOn,
  onChange,
  position = 'right-4 top-[max(1rem,env(safe-area-inset-top))]',
}: StraightenToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={() => onChange(!isOn)}
      // A tap here isn't a tap on the camera, which would refocus it.
      onPointerDown={(event) => event.stopPropagation()}
      className={`btn-small absolute z-10 ${position} ${
        isOn ? 'btn-main' : 'border border-white/40 bg-black/50 text-white'
      }`}
    >
      Straighten: {isOn ? 'on' : 'off'}
    </button>
  );
}
