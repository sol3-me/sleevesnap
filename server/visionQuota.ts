/** The day AI scans are counted against (YYYY-MM-DD). Limits reset at midnight UTC. */
export const visionDateKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
