import type { ReactNode } from 'react';

/** The right-hand end of the header: the account, settings and signing out. */
export function HeaderButtons({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 items-center md:ml-auto md:gap-1">{children}</div>;
}
