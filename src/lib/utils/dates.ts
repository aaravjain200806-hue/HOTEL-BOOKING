const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

export function parseIsoDate(value: string): Date {
  if (!isValidIsoDate(value)) {
    throw new Error(`Invalid ISO calendar date: ${value}`);
  }
  const [y, m, d] = value.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toIsoDate(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const date = parseIsoDate(dateStr);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

export function todayIsoUtc(): string {
  const now = new Date();
  return toIsoDate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())));
}

export function nightsBetween(checkIn: string, checkOut: string): number {
  const start = parseIsoDate(checkIn).getTime();
  const end = parseIsoDate(checkOut).getTime();
  const diffDays = Math.round((end - start) / 86_400_000);
  if (diffDays <= 0) {
    throw new Error("Check-out date must be after check-in date");
  }
  return diffDays;
}

export function enumerateStayNights(checkIn: string, checkOut: string): string[] {
  const nights = nightsBetween(checkIn, checkOut);
  const dates: string[] = [];
  for (let i = 0; i < nights; i += 1) {
    dates.push(addDaysIso(checkIn, i));
  }
  return dates;
}

export function isWeekendStayDate(dateStr: string): boolean {
  const day = parseIsoDate(dateStr).getUTCDay();
  // Friday (5) and Saturday (6) nights are standard weekend stay nights
  return day === 5 || day === 6;
}

export function formatDisplayDate(dateStr: string): string {
  const date = parseIsoDate(dateStr);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function formatShortDate(dateStr: string): string {
  const date = parseIsoDate(dateStr);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}
