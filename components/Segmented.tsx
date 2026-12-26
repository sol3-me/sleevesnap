interface SegmentedProps<Key extends string> {
  label: string;
  /** Leave one out when it doesn't apply. */
  options: Partial<Record<Key, string>>;
  value: Key;
  onChange: (key: Key) => void;
  className?: string;
}

/** A few choices side by side, one of them on. */
export function Segmented<Key extends string>({ label, options, value, onChange, className = '' }: SegmentedProps<Key>) {
  return (
    <div role="group" aria-label={label} className={`segments ${className}`}>
      {(Object.entries(options) as Array<[Key, string]>).map(([key, name]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className="segment">
          {name}
        </button>
      ))}
    </div>
  );
}
