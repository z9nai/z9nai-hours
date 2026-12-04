import { Flag, Thermometer, TreePalm } from 'lucide-react';
import { Absence, AbsenceType } from './types';

export const ABSENCE_TYPES: Record<AbsenceType, {
  label: string;
  icon: typeof TreePalm;
  text: string;      // dark mode text/icon color
  textLight: string; // light mode text/icon color
  stripe: string;    // dark mode column stripe
  stripeLight: string;
}> = {
  ferien:   { label: 'Ferien',   icon: TreePalm,    text: 'text-green-600', textLight: 'text-green-800', stripe: 'rgba(22,163,74,0.10)',   stripeLight: 'rgba(21,128,61,0.08)' },
  krank:    { label: 'Krank',    icon: Thermometer, text: 'text-rose-400',  textLight: 'text-rose-700',  stripe: 'rgba(251,113,133,0.07)', stripeLight: 'rgba(225,29,72,0.07)' },
  feiertag: { label: 'Feiertag', icon: Flag,        text: 'text-sky-300',   textLight: 'text-sky-600',   stripe: 'rgba(125,211,252,0.07)', stripeLight: 'rgba(2,132,199,0.07)' },
};

export const ABSENCE_ORDER: AbsenceType[] = ['ferien', 'krank', 'feiertag'];

// A day holds one full-day absence or up to two half-day absences
// (e.g. ½ Ferien + ½ Feiertag)
export type DayAbsences = Absence[];

// Older absences.json files stored a single object per day
export const toDayAbsences = (v: unknown): DayAbsences =>
  Array.isArray(v) ? v : v && typeof v === 'object' ? [v as Absence] : [];

// Share of a working day that is off: a full day 1, each half 0.5 (max 1)
export const absenceDays = (list: DayAbsences | undefined) =>
  Math.min(1, (list ?? []).reduce((s, a) => s + (a.half ? 0.5 : 1), 0));

export const absenceLabel = (list: DayAbsences) =>
  list.map(a => `${ABSENCE_TYPES[a.type].label}${a.half ? ' ½' : ''}`).join(' + ');

// A full day of Ferien / Krank (one full-day absence or two halves) blocks new
// bookings. A Feiertag never does: clients without that holiday still get
// worked for, and as it lowers the Soll those hours end up as overtime.
export const blocksBooking = (list: DayAbsences | undefined) =>
  absenceDays((list ?? []).filter(a => a.type !== 'feiertag')) >= 1;

// ── Vacation entitlement (Ferienanspruch) ──
const isoDay = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

// Entitlement of a year; pro rata (rounded to half days) in the year the
// company started, none before it
export function vacationEntitlement(year: number, daysPerYear: number, start = ''): number {
  const sy = start ? Number(start.slice(0, 4)) : 0;
  if (year < sy) return 0;
  if (year > sy) return daysPerYear;
  const first = new Date(year, 0, 1).getTime();
  const total = (new Date(year + 1, 0, 1).getTime() - first) / 86400000;
  const [, m, d] = start.split('-').map(Number);
  const left = total - Math.round((new Date(year, m - 1, d).getTime() - first) / 86400000);
  return Math.round((daysPerYear * left) / total * 2) / 2;
}

// Ferien on working days (Mon–Fri, half days 0.5) of a year from the company
// start, split into days up to `today` (ISO) and planned days after it
export function vacationTaken(off: Record<string, DayAbsences>, year: number, start = '', today = ''): { taken: number; planned: number } {
  let taken = 0, planned = 0;
  for (let m = 1; m <= 12; m++) {
    const last = new Date(year, m, 0).getDate();
    for (let d = 1; d <= last; d++) {
      const wd = new Date(year, m - 1, d).getDay();
      if (wd === 0 || wd === 6) continue;
      const iso = isoDay(year, m, d);
      if (start && iso < start) continue;
      const n = (off[iso] ?? []).filter(a => a.type === 'ferien').reduce((s, a) => s + (a.half ? 0.5 : 1), 0);
      if (!n) continue;
      if (today && iso > today) planned += Math.min(1, n); else taken += Math.min(1, n);
    }
  }
  return { taken, planned };
}
