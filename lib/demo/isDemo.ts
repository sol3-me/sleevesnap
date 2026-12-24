export const DEMO_PATH = '/demo';

/** Whether this page was opened as the demo. Going in or out of it always loads the page again, so nothing carries over. */
export const isDemo = typeof window !== 'undefined' && /^\/demo(\/|$)/.test(window.location.pathname);
