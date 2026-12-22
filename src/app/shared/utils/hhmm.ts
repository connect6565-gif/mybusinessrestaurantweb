// Durations typed and shown as hours:minutes (02:30), kept as whole minutes.

// 150 -> "02:30", 0 -> "00:00", 7230 -> "120:30"
export function minutesToHhmm(minutes: number | null | undefined): string {
  const m = Math.max(0, Math.round(minutes ?? 0));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

// "02:30" / "2:30" / "2" / "230" (no colon: hours) -> minutes; "" -> 0; not a duration (or minutes > 59) -> null
export function hhmmToMinutes(text: string | null | undefined): number | null {
  const s = (text ?? '').trim();
  if (!s) return 0;
  const m = /^(\d{1,4})(?::(\d{1,2}))?$/.exec(s);
  if (!m) return null;
  const minutes = m[2] === undefined ? 0 : Number(m[2]);
  if (minutes > 59) return null;
  return Number(m[1]) * 60 + minutes;
}

// Arabic / Persian digits as 0-9
export function latinDigits(text: string | null | undefined): string {
  return (text ?? '').toString().replace(/[\u0660-\u0669\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) & 0xF));
}

// The 00:00 mask: the digits typed fill it from the right (2 -> 00:02, 23 -> 00:23, 230 -> 02:30, 12030 -> 120:30)
export function maskHhmm(text: string | null | undefined): string {
  const digits = latinDigits(text).replace(/\D/g, '').replace(/^0+/, '').slice(0, 5).padStart(4, '0');
  return `${digits.slice(0, -2)}:${digits.slice(-2)}`;
}

// A time of a file -> minutes: "2:30", "02:30:00", a number of hours ("2.5" = 02:30); "" -> 0; not a time -> null
export function durationToMinutes(text: string | null | undefined): number | null {
  const s = latinDigits(text).replace('\u066B', '.').trim();
  if (!s) return 0;
  const m = /^(\d{1,5}):(\d{1,2})(?::(\d{1,2})(?:\.\d+)?)?$/.exec(s);
  if (m) return Number(m[2]) > 59 || Number(m[3] ?? 0) > 59 ? null : Number(m[1]) * 60 + Number(m[2]) + (Number(m[3] ?? 0) >= 30 ? 1 : 0);
  return /^\d+(?:[.,]\d+)?$/.test(s) ? Math.round(Number(s.replace(',', '.')) * 60) : null;
}
