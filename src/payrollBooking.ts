// Salary booking for bexio: gross salary is the expense, deductions and child
// allowances run through current accounts, employer contributions are booked
// as separate social insurance expense.
import { PayrollAccounts, PayrollData } from './types';
import { PayrollCalc } from './payroll';

export const DEFAULT_PAYROLL_ACCOUNTS: PayrollAccounts = {
  salary: '5000',
  agAhv: '5700', agFak: '5710', agBvg: '5720', agAccident: '5730', agKtg: '5740',
  kkAhv: '2271', kkBvg: '2270', kkFak: '2272',
  kkAccident: '', kkKtg: '', // empty: the company pays these premiums itself, nothing runs through the salary
  bank: '1020',
};

export const ACCOUNT_LABELS: Record<keyof PayrollAccounts, string> = {
  salary: 'Lohnaufwand',
  agAhv: 'AG AHV/IV/EO/ALV + VK', agFak: 'AG FAK', agBvg: 'AG BVG', agAccident: 'AG Unfallversicherung', agKtg: 'AG Krankentaggeld',
  kkAhv: 'KK AHV/IV/EO/ALV', kkBvg: 'KK Vorsorgeeinrichtung', kkFak: 'KK FAK', kkAccident: 'KK Unfallversicherung', kkKtg: 'KK Krankentaggeld',
  bank: 'Auszahlung',
};

export const payrollAccounts = (data: PayrollData): PayrollAccounts => {
  const merged = { ...DEFAULT_PAYROLL_ACCOUNTS, ...data.accounts };
  return Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, String(v ?? '').trim()])) as unknown as PayrollAccounts;
};

export interface PayrollEntry { debit: string; credit: string; amount: number; text: string }
export interface SkippedLine { text: string; amount: number; missing: string }
export interface PayrollPlan {
  entries: PayrollEntry[];
  skipped: SkippedLine[];   // employer contributions without an account: not booked
  salaryTotal: number;      // debit total of the salary account (= gross)
  bankTotal: number;        // credit total of the bank account (= payout)
}

export class PayrollBookingError extends Error {}

const round2 = (n: number) => Math.round(n * 100) / 100;
const same = (a: number, b: number) => Math.abs(a - b) < 0.005;
const chf = (n: number) => n.toFixed(2);

export const payrollMonthLabel = (ym: string) =>
  new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1).toLocaleDateString('de-CH', { month: 'long', year: 'numeric' });

export function payrollPlan(calc: PayrollCalc, accounts: PayrollAccounts): PayrollPlan {
  const month = payrollMonthLabel(calc.ym);
  if (!(calc.base > 0)) throw new PayrollBookingError(`Lohn ${month}: kein Bruttolohn, nichts zu buchen`);
  if (calc.withholdingTax > 0) throw new PayrollBookingError(`Lohn ${month}: Quellensteuer wird bei der bexio-Buchung noch nicht unterstützt`);
  if (calc.advance > 0) throw new PayrollBookingError(`Lohn ${month}: à-conto-Zahlungen werden bei der bexio-Buchung noch nicht unterstützt`);

  const entries: PayrollEntry[] = [];
  const skipped: SkippedLine[] = [];
  type Key = keyof PayrollAccounts;

  // Deducted from the employee or paid out: the money exists, so every account is required
  const required = (debit: Key, credit: Key, amount: number, what: string) => {
    amount = round2(amount);
    if (amount < 0) throw new PayrollBookingError(`Lohn ${month}: ${what} ist negativ (${chf(amount)})`);
    if (amount === 0) return;
    for (const k of [debit, credit]) {
      if (!accounts[k]) throw new PayrollBookingError(`Lohn ${month}: ${what} ${chf(amount)}, aber kein Konto «${ACCOUNT_LABELS[k]}» hinterlegt`);
    }
    entries.push({ debit: accounts[debit], credit: accounts[credit], amount, text: `Lohn ${month}: ${what}` });
  };
  // Employer contribution: without an account the company books the premium invoice itself
  const optional = (debit: Key, credit: Key, amount: number, what: string) => {
    amount = round2(amount);
    if (amount <= 0) return;
    const missing = [debit, credit].filter(k => !accounts[k]);
    if (missing.length) {
      skipped.push({ text: what, amount, missing: missing.map(k => ACCOUNT_LABELS[k]).join(', ') });
      return;
    }
    entries.push({ debit: accounts[debit], credit: accounts[credit], amount, text: `Lohn ${month}: ${what}` });
  };

  // ── Salary payment ──
  const ahvAlv = round2(calc.ahv + calc.alv);
  required('salary', 'kkAhv', ahvAlv, 'AHV/IV/EO/ALV Arbeitnehmer');
  required('salary', 'kkAccident', calc.nbu, 'Unfallversicherung Arbeitnehmer');
  required('salary', 'kkKtg', calc.ktg, 'Krankentaggeld Arbeitnehmer');
  required('salary', 'kkBvg', calc.bvg, 'BVG Arbeitnehmer');
  required('kkFak', 'bank', calc.allowance, 'Kinderzulagen');
  const rest = round2(calc.base - ahvAlv - calc.nbu - calc.ktg - calc.bvg);
  required('salary', 'bank', rest, 'Auszahlung Nettolohn');

  // ── Employer contributions ──
  optional('agAhv', 'kkAhv', calc.agAhv + calc.agAlv + calc.vk, 'AHV/IV/EO/ALV + Verwaltungskosten Arbeitgeber');
  optional('agFak', 'kkFak', calc.fak, 'FAK Arbeitgeber');
  optional('agBvg', 'kkBvg', calc.agBvg + calc.agBvgRisk, 'BVG Arbeitgeber (Sparbeitrag + Risiko)');
  optional('agAccident', 'kkAccident', calc.bu, 'Unfallversicherung Arbeitgeber');
  optional('agKtg', 'kkKtg', calc.agKtg, 'Krankentaggeld Arbeitgeber');

  // ── Controls ──
  const total = (side: 'debit' | 'credit', account: string) =>
    round2(entries.filter(e => e[side] === account).reduce((n, e) => n + e.amount, 0));
  const salaryTotal = total('debit', accounts.salary), bankTotal = total('credit', accounts.bank);
  if (!same(salaryTotal, calc.base)) {
    throw new PayrollBookingError(`Lohn ${month}: Soll ${accounts.salary} total ${chf(salaryTotal)} ≠ Bruttolohn ${chf(calc.base)}`);
  }
  if (!same(bankTotal, calc.payout)) {
    throw new PayrollBookingError(`Lohn ${month}: Haben ${accounts.bank} total ${chf(bankTotal)} ≠ Auszahlung ${chf(calc.payout)}`);
  }
  for (const e of entries) {
    if (e.debit === e.credit) throw new PayrollBookingError(`Lohn ${month}: Soll und Haben sind gleich (${e.debit}) bei «${e.text}»`);
  }
  return { entries, skipped, salaryTotal, bankTotal };
}

// The bookings of one month; throws if the totals do not match gross salary and payout
export const payrollEntries = (calc: PayrollCalc, accounts: PayrollAccounts): PayrollEntry[] => payrollPlan(calc, accounts).entries;
