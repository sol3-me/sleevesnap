import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { Toaster } from 'sonner';
import { useAuth } from '../contexts/AuthContext';
import { CaptureUploadProvider } from '../contexts/CaptureUploadContext';
import { ScanProvider } from '../contexts/ScanContext';
import { useCapturesQuery } from '../hooks/useCaptures';
import { useScrollPlaces } from '../hooks/useScrollPlaces';
import { useSettingsQuery } from '../hooks/useSettings';
import { reviewCount } from '../lib/captureTray';
import { isDemo } from '../lib/demo/isDemo';
import { getProviderLabel } from '../lib/authProviderLabel';
import { getBrowserLocales, resolveEffectivePreferredRegion } from '../lib/detectRegionFromLocale';
import { getRegionLabel } from '../lib/regionLabel';
import { DemoBar } from './DemoBar';
import { Icons } from './Icons';
import { Logo } from './Logo';
import { RegionFlag } from './RegionFlag';

/** Who's signed in, badged with their region flag. Phones only have room for the buttons beside it. */
function AccountBadge() {
  const { user } = useAuth();
  const { data: settings } = useSettingsQuery();
  if (!user) return null;

  const label = user.displayName ?? user.email ?? 'Signed in';
  const region = resolveEffectivePreferredRegion(settings.preferredRegion, getBrowserLocales());
  const details = [
    label,
    user.displayName && user.email,
    getProviderLabel(user),
    `Preferred region: ${getRegionLabel(region) ?? region}`,
  ];

  return (
    <div className="hidden min-w-0 items-center gap-2.5 md:flex" title={details.filter(Boolean).join('\n')}>
      <div className="relative shrink-0">
        {user.photoURL ? (
          <img src={user.photoURL} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full" />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-sm font-semibold text-white">
            {label.charAt(0).toUpperCase()}
          </span>
        )}
        <RegionFlag
          code={region}
          className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full text-[8px] leading-none ring-2 ring-vinyl-950"
        />
      </div>
      <span className="hidden max-w-40 truncate text-sm text-gray-300 lg:block">{label}</span>
    </div>
  );
}

const headerLinkClassName =
  'inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold text-gray-400 transition-colors hover:bg-white/5 hover:text-white aria-[current=page]:bg-white/10 aria-[current=page]:text-white';
const mobileNavLinkClassName =
  'flex min-w-16 flex-col items-center gap-0.5 py-2 text-[11px] font-medium text-gray-400 transition-colors aria-[current=page]:text-white';

function SignOutButton() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  const label = isDemo ? 'Leave the demo' : 'Sign out';

  return (
    <button type="button" onClick={() => void signOut()} title={label} aria-label={label} className="btn-icon">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
    </button>
  );
}

/** Links to photos waiting to be reviewed. Shows nothing when there are none. */
function ReviewBadge({ className }: { className: string }) {
  const { data: tray } = useCapturesQuery();
  const count = reviewCount(tray?.items ?? []);
  if (count === 0) return null;

  return (
    <Link
      to="/review"
      aria-label={`Review ${count} ${count === 1 ? 'photo' : 'photos'}`}
      className={`flex h-6 min-w-6 items-center justify-center rounded-full bg-white px-1.5 text-xs font-bold text-vinyl-950 ${className}`}
    >
      {count > 99 ? '99+' : count}
    </Link>
  );
}

interface LatestRelease {
  tag_name?: string;
  html_url?: string;
}

/** Live release tag from GitHub Releases, falling back to the build-time version until one exists. */
function VersionBadge() {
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

const creditLinkClassName = 'transition-colors hover:text-gray-200';

function MusicBrainzCredit({ className = '' }: { className?: string }) {
  return (
    <a href="https://musicbrainz.org" target="_blank" rel="noopener noreferrer" className={`${creditLinkClassName} ${className}`}>
      powered by musicbrainz <span aria-label="heart">❤</span>
    </a>
  );
}

function HeaderNav() {
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      <Link to="/" className={headerLinkClassName} activeOptions={{ exact: true, includeSearch: false }}>
        <Icons.Home /> Collection
      </Link>
      <Link to="/discover" className={headerLinkClassName}>
        <Icons.Search /> Discover
      </Link>
      <div className="flex items-center">
        <Link to="/scan" className={headerLinkClassName}>
          <Icons.Camera /> Scan
        </Link>
        <ReviewBadge className="ml-1" />
      </div>
    </nav>
  );
}

export function RootLayout() {
  const scrollerRef = useScrollPlaces();
  const location = useLocation();
  const isScanRoute = location.pathname === '/scan';

  return (
    <CaptureUploadProvider>
    <ScanProvider>
      <div className="flex h-dvh flex-col overflow-hidden bg-vinyl-950 text-white">
        <DemoBar />
        <header className="z-20 shrink-0 border-b border-white/5">
          <div className="page flex min-h-16 items-center gap-2 px-4 md:gap-4 md:px-8">
            <Logo />
            <HeaderNav />
            <MusicBrainzCredit className="ml-auto text-[10px] text-gray-400 md:hidden" />
            <div className="flex min-w-0 items-center md:ml-auto md:gap-1">
              <AccountBadge />
              <Link to="/settings" title="Settings" aria-label="Settings" className="btn-icon md:ml-2 aria-[current=page]:text-white">
                <Icons.Settings />
              </Link>
              <SignOutButton />
            </div>
          </div>
        </header>

        <main className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {/* Scrollable route content — sized to exactly what's left after the header,
              so a page using h-full (like the camera view) never overflows the viewport. */}
          <div ref={scrollerRef} className="flex-1 overflow-y-auto">
            <div className={isScanRoute ? 'h-full' : 'md:min-h-[calc(100%-4rem)]'}>
              <Outlet />
            </div>
            {!isScanRoute && (
              <footer className="page hidden h-16 items-center gap-6 px-8 text-xs text-gray-400 md:flex">
                <MusicBrainzCredit />
                <a href="https://github.com/sol3uk" target="_blank" rel="noopener noreferrer" className={creditLinkClassName}>
                  made by sol3uk
                </a>
                <span className="ml-auto">
                  <VersionBadge />
                </span>
              </footer>
            )}
          </div>

          {/* Mobile Navigation Bar (Bottom Sticky) */}
          {!isScanRoute && (
            <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-vinyl-950/85 backdrop-blur-xl border-t border-white/5 pb-safe">
              <div className="flex items-end justify-around px-4">
                <Link to="/" className={mobileNavLinkClassName} activeOptions={{ exact: true, includeSearch: false }}>
                  <Icons.Home />
                  <span>Collection</span>
                </Link>
                <div className="relative -mt-6">
                  <Link to="/scan" aria-label="Scan a record" className="flex flex-col items-center pb-1">
                    <span className="flex items-center justify-center w-14 h-14 rounded-full bg-vinyl-accent text-vinyl-950 ring-4 ring-vinyl-950 transition-colors hover:bg-vinyl-accent-soft">
                      <Icons.Camera />
                    </span>
                  </Link>
                  <ReviewBadge className="absolute -right-2 -top-1 h-7 min-w-7 ring-4 ring-vinyl-950" />
                </div>
                <Link to="/discover" className={mobileNavLinkClassName}>
                  <Icons.Search />
                  <span>Discover</span>
                </Link>
              </div>
            </nav>
          )}
        </main>
        <Toaster theme="dark" position="top-center" richColors />
      </div>
    </ScanProvider>
    </CaptureUploadProvider>
  );
}
