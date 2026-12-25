import { useEffect, useState } from 'react';

interface LatestRelease {
  tag_name?: string;
  html_url?: string;
}

/** Live release tag from GitHub Releases, falling back to the build-time version until one exists. */
export function VersionBadge() {
  const [release, setRelease] = useState<LatestRelease | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch('https://api.github.com/repos/sol3-me/sleevesnap/releases/latest', {
      headers: { Accept: 'application/vnd.github+json' },
    })
      .then((res) => (res.ok ? (res.json() as Promise<LatestRelease>) : null))
      .then((data) => {
        if (!cancelled && data?.tag_name) setRelease(data);
      })
      .catch(() => {
        // Keep the build-time fallback if the request fails.
      });
    return () => {
      cancelled = true;
    };
  }, []);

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

/** The header's credits on phones, which have no footer. */
export function MobileCredits() {
  return <MusicBrainzCredit className="ml-auto text-[10px] text-gray-400 md:hidden" />;
}
