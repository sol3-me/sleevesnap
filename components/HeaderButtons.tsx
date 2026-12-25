import type { ReactNode } from 'react';

/**
 * The right-hand end of the header: the account, settings and signing out.
 *
 * Phones keep the buttons full size, so the credits wrap instead. The negative margin lines the
 * icons up with the page's edge, as each has 12px of space around it to make it easier to tap.
 */
export function HeaderButtons({ children }: { children: ReactNode }) {
  return <div className="-mr-3 flex shrink-0 items-center md:mr-0 md:ml-auto md:min-w-0 md:shrink md:gap-1">{children}</div>;
}
