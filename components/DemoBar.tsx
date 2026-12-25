import { BROWSE_OPTIONS, chooseBrowseOption, hasBrowseOptions, useBrowseOption } from '../hooks/useBrowseOption';
import { isDemo } from '../lib/demo/isDemo';
import { Segmented } from './Segmented';

/** Says this is the demo, and how to get the real thing. */
export function DemoBar() {
  const browseOption = useBrowseOption();
  if (!isDemo) return null;
  return (
    <>
      <div className="shrink-0 bg-vinyl-accent text-vinyl-950">
        <div className="page flex min-h-9 items-center justify-between gap-3 px-4 text-xs md:px-8 md:text-sm">
          <p>
            <strong>Demo.</strong> <span className="hidden sm:inline">Try anything you like.</span> Changes go when you close the tab.
          </p>
          <a href="/signup" className="shrink-0 py-2 font-bold underline underline-offset-2">
            Start your own
          </a>
        </div>
      </div>
      {hasBrowseOptions && (
        <div className="shrink-0 bg-vinyl-900 px-2 py-1.5">
          <Segmented
            label="Shelf control to try"
            options={BROWSE_OPTIONS}
            value={browseOption}
            onChange={chooseBrowseOption}
            className="mx-auto max-w-lg [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-1"
          />
        </div>
      )}
    </>
  );
}
