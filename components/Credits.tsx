import { useQuery } from '@tanstack/react-query';

interface LatestRelease {
  tag_name?: string;
  html_url?: string;
}

async function getLatestRelease(): Promise<LatestRelease> {
  const res = await fetch('https://api.github.com/repos/sol3-me/sleevesnap/releases/latest', {
    headers: { Accept: 'application/vnd.github+json' },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return res.json();
}

/** Live release tag from GitHub Releases, falling back to the build-time version until one exists. */
export function VersionBadge() {
  // Cached, as the header and the footer both show this and GitHub limits how often we can ask.
  const { data: release } = useQuery({
    queryKey: ['latestRelease'],
    queryFn: getLatestRelease,
    staleTime: Infinity,
    retry: false,
  });

  if (release?.tag_name) {
    return (
      <a
        href={release.html_url ?? 'https://github.com/sol3-me/sleevesnap/releases/latest'}
        target="_blank"
        rel="noopener noreferrer"
        className="hover:text-gray-300 transition-colors"
      >
        {release.tag_name}
      </a>
    );
  }

  return <span>v{__APP_VERSION__}</span>;
}

export const creditLinkClassName = 'transition-colors hover:text-gray-200';

export function MusicBrainzCredit({ className = '' }: { className?: string }) {
  return (
    <a href="https://musicbrainz.org" target="_blank" rel="noopener noreferrer" className={`${creditLinkClassName} ${className}`}>
      powered by musicbrainz <span aria-label="heart">❤</span>
    </a>
  );
}

/** The credits and version at the end of every page. On phones, the space below them clears the navigation bar. */
export function Footer() {
  return (
    <footer className="page flex shrink-0 items-center gap-6 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] text-xs text-gray-400 md:h-16 md:px-8 md:py-0">
      <MusicBrainzCredit />
      <a href="https://github.com/sol3uk" target="_blank" rel="noopener noreferrer" className={`hidden md:inline ${creditLinkClassName}`}>
        made by sol3uk
      </a>
      <span className="ml-auto">
        <VersionBadge />
      </span>
    </footer>
  );
}
