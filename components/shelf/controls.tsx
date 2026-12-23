/** Controls shared by the shelf's Customise page and the record editor. */

export const chipClass = (isOn: boolean) =>
  `min-h-11 rounded-full border px-4 text-sm font-semibold transition-colors ${
    isOn ? 'border-vinyl-accent bg-vinyl-accent text-vinyl-950' : 'border-white/10 bg-white/5 text-white hover:bg-white/10'
  }`;

export function Panel({ title, children }: { title: string; children?: any }) {
  return (
    <section className="min-w-0 rounded-2xl border border-white/5 bg-vinyl-800 p-4">
      <h3 className="mb-3 truncate text-base font-semibold text-white">{title}</h3>
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children?: any }) {
  return (
    <div className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 py-1.5 text-sm text-gray-400">
      <span>{label}</span>
      {children}
    </div>
  );
}

export function Chips<Key extends string>({
  label,
  options,
  value,
  fontFor,
  onChange,
}: {
  label: string;
  options: Record<Key, string>;
  value: Key;
  fontFor?: (key: Key) => string;
  onChange: (key: Key) => void;
}) {
  return (
    <div role="group" aria-label={label} className="mb-3 flex flex-wrap gap-1.5">
      {(Object.entries(options) as Array<[Key, string]>).map(([key, name]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          className={chipClass(value === key)}
          style={fontFor && { fontFamily: fontFor(key) }}
          onClick={() => onChange(key)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}

export function Switch({
  label,
  detail,
  isOn,
  onChange,
}: {
  label: string;
  detail: string;
  isOn: boolean;
  onChange: (isOn: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      onClick={() => onChange(!isOn)}
      className="flex w-full items-center gap-4 rounded-2xl border border-white/5 bg-vinyl-800 p-4 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold text-white">{label}</span>
        <span className="mt-1 block text-sm text-gray-400">{detail}</span>
      </span>
      <span className={`flex h-8 w-14 shrink-0 rounded-full p-1 transition-colors ${isOn ? 'bg-vinyl-accent' : 'bg-white/15'}`}>
        <span className={`h-6 w-6 rounded-full bg-white transition-transform ${isOn ? 'translate-x-6' : ''}`} />
      </span>
    </button>
  );
}

export function Toggle({ label, isOn, onChange }: { label: string; isOn: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button type="button" aria-pressed={isOn} className={chipClass(isOn)} onClick={() => onChange(!isOn)}>
      {label}
    </button>
  );
}

export function Choice<Key extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<Key, string>;
  value: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <Row label={label}>
      <select
        aria-label={label}
        value={value}
        onChange={(event: { target: { value: string } }) => onChange(event.target.value as Key)}
        className="min-h-11 w-full rounded-full border border-white/10 bg-white/5 px-4 text-sm font-medium text-white [&>option]:bg-vinyl-900"
      >
        {(Object.entries(options) as Array<[Key, string]>).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <Row label={label}>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event: { target: HTMLInputElement }) => onChange(event.target.valueAsNumber)}
        className="h-11 w-full accent-vinyl-accent"
      />
    </Row>
  );
}

export function Colours({
  label,
  colours,
  value,
  onChange,
}: {
  label: string;
  colours: string[];
  value: string;
  onChange: (colour: string) => void;
}) {
  const ring = (isOn: boolean) => (isOn ? 'border-white ring-2 ring-vinyl-accent' : 'border-white/25');
  const isOwn = !colours.includes(value);
  return (
    <Row label={label}>
      <div role="group" aria-label={label} className="flex flex-wrap gap-2">
        {colours.map((colour) => (
          <button
            key={colour}
            type="button"
            aria-label={`${label} ${colour}`}
            aria-pressed={value === colour}
            onClick={() => onChange(colour)}
            className={`h-9 w-9 rounded-full border-2 ${ring(value === colour)}`}
            style={{ backgroundColor: colour }}
          />
        ))}
        <label
          title="Any colour"
          className={`relative h-9 w-9 cursor-pointer overflow-hidden rounded-full border-2 focus-within:outline-2 ${ring(isOwn)}`}
          style={{
            background: isOwn ? value : 'conic-gradient(#f44, #fb3, #ff4, #4d6, #3cf, #54f, #f4c, #f44)',
          }}
        >
          <input
            type="color"
            aria-label={`${label}, any colour`}
            value={value}
            onChange={(event: { target: { value: string } }) => onChange(event.target.value)}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
      </div>
    </Row>
  );
}
