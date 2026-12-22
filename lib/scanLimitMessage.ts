const formatLocalTime = (date: Date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** Shown when today's AI scans are used up. Usage resets at midnight UTC, given here in local time. */
export function scanLimitMessage(now: Date, formatTime: (date: Date) => string = formatLocalTime): string {
  const resetsAt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return `You've used today's AI scans. Each one costs money to run, so there's a daily limit. It resets at ${formatTime(resetsAt)}. You can still search by hand.`;
}
