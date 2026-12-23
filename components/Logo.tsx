import { Link } from '@tanstack/react-router';

/** The brand mark: a tiny record next to the wordmark. */
export function Wordmark({ className = 'text-lg' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-[0.5em] font-bold tracking-tight text-white ${className}`}>
      <span className="relative h-[1.15em] w-[1.15em] shrink-0 rounded-full bg-vinyl-accent">
        <span className="absolute inset-[33%] rounded-full bg-vinyl-950" />
      </span>
      <span>
        sleeve<span className="text-vinyl-accent">snap</span>
      </span>
    </span>
  );
}

export function Logo() {
  return (
    <Link to="/" aria-label="sleevesnap" className="shrink-0">
      <Wordmark />
    </Link>
  );
}
