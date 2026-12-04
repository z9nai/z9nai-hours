import { describe, expect, it } from 'vitest';
import { PayrollData, PayrollRates } from './types';
import { DEFAULT_RATES, calcMonth } from './payroll';
import { DEFAULT_PAYROLL_ACCOUNTS, PayrollBookingError, payrollAccounts, payrollEntries, payrollPlan } from './payrollBooking';

const YM = '2026-07';
const data = (rates: Partial<PayrollRates> = {}, month: object = {}, accounts: object = {}): PayrollData => ({
  employee: { name: 'Test', ahvNr: '' },
  rates: { 2026: { ...DEFAULT_RATES, bvgSalary: 144000, ...rates } },
  months: { [YM]: { gross: 12000, children: 3, paidAt: '2026-07-25', ...month } },
  accounts,
});
const sum = (list: { amount: number }[]) => Math.round(list.reduce((n, e) => n + e.amount, 0) * 100) / 100;
const line = (list: ReturnType<typeof payrollEntries>, debit: string, credit: string) =>
  list.find(e => e.debit === debit && e.credit === credit)?.amount;

describe('payrollEntries', () => {
  it('Juli 2026: Soll 5000 = Brutto, Haben Bank = Auszahlung', () => {
    const d = data({}, {}, { kkAccident: '2273' });
    const c = calcMonth(d, YM);
    expect(c).toMatchObject({ base: 12000, ahv: 636, alv: 132, nbu: 207, bvg: 1224.4, allowance: 840, payout: 10640.6 });

    const entries = payrollEntries(c, payrollAccounts(d));
    expect(sum(entries.filter(e => e.debit === '5000'))).toBe(12000);
    expect(sum(entries.filter(e => e.credit === '1020'))).toBe(10640.6);
    expect(line(entries, '5000', '2271')).toBe(768);
    expect(line(entries, '5000', '2273')).toBe(207);
    expect(line(entries, '5000', '2270')).toBe(1224.4);
    expect(line(entries, '2272', '1020')).toBe(840);
    expect(line(entries, '5000', '1020')).toBe(9800.6);
    // employer: AHV 636 + ALV 132, BVG savings 1224.40; FAK/VK/BU/KTG are 0 and not booked
    expect(line(entries, '5700', '2271')).toBe(768);
    expect(line(entries, '5720', '2270')).toBe(1224.4);
    expect(entries).toHaveLength(7);
    expect(entries.every(e => e.amount > 0)).toBe(true);
  });

  it('Unfallversicherung ganz zulasten der Firma: kein Abzug, kein Konto nötig', () => {
    const d = data({ nbu: 0 });
    const c = calcMonth(d, YM);
    const entries = payrollEntries(c, payrollAccounts(d));
    expect(c.payout).toBe(10847.6);
    expect(sum(entries.filter(e => e.debit === '5000'))).toBe(12000);
    expect(sum(entries.filter(e => e.credit === '1020'))).toBe(10847.6);
    expect(entries.some(e => e.text.includes('Unfall'))).toBe(false);
  });

  it('Abzug ohne Konto bricht ab statt falsch zu buchen', () => {
    const d = data(); // NBU 1.725 %, kkAccident leer
    expect(() => payrollEntries(calcMonth(d, YM), payrollAccounts(d))).toThrow(/Unfallversicherung Arbeitnehmer 207\.00.*KK Unfallversicherung/);
  });

  it('Arbeitgeberbeitrag ohne Konto wird nicht gebucht, aber ausgewiesen', () => {
    const d = data({ nbu: 0, bu: 0.1 });
    const plan = payrollPlan(calcMonth(d, YM), payrollAccounts(d));
    expect(plan.skipped).toEqual([{ text: 'Unfallversicherung Arbeitgeber', amount: 12, missing: 'KK Unfallversicherung' }]);
    expect(plan.entries.some(e => e.debit === '5730')).toBe(false);
  });

  it('BVG: Risikoprämie nur Arbeitgeber, Sparbeitrag 0/25 ohne Arbeitnehmerbuchung', () => {
    const d = data({ nbu: 0, bvgEmployee: 0, bvgEmployer: 25, bvgRiskEmployer: 2400 });
    const c = calcMonth(d, YM);
    expect(c).toMatchObject({ bvg: 0, agBvg: 2448.8, agBvgRisk: 200 });
    const entries = payrollEntries(c, payrollAccounts(d));
    expect(line(entries, '5000', '2270')).toBeUndefined();
    expect(line(entries, '5720', '2270')).toBe(2648.8);
    expect(sum(entries.filter(e => e.debit === '5000'))).toBe(12000);
  });

  it('alle Arbeitgeberbeiträge mit Konten', () => {
    const d = data({ ktg: 0.5, agKtg: 0.5, fak: 1.5, vk: 3, bu: 0.1 }, {}, { kkAccident: '2273', kkKtg: '2274' });
    const c = calcMonth(d, YM);
    const plan = payrollPlan(c, payrollAccounts(d));
    expect(plan.skipped).toEqual([]);
    expect(line(plan.entries, '5000', '2274')).toBe(c.ktg);
    expect(line(plan.entries, '5700', '2271')).toBe(Math.round((c.agAhv + c.agAlv + c.vk) * 100) / 100);
    expect(line(plan.entries, '5710', '2272')).toBe(c.fak);
    expect(line(plan.entries, '5730', '2273')).toBe(c.bu);
    expect(line(plan.entries, '5740', '2274')).toBe(c.agKtg);
    expect(plan.salaryTotal).toBe(c.base);
    expect(plan.bankTotal).toBe(c.payout);
  });

  it('Quellensteuer, à-conto und leere Monate werden abgelehnt', () => {
    const acc = { ...DEFAULT_PAYROLL_ACCOUNTS, kkAccident: '2273' };
    expect(() => payrollEntries(calcMonth(data({}, { withholdingTax: 500 }), YM), acc)).toThrow(PayrollBookingError);
    expect(() => payrollEntries(calcMonth(data({}, { advance: 1000 }), YM), acc)).toThrow(PayrollBookingError);
    expect(() => payrollEntries(calcMonth(data({}, { gross: 0 }), YM), acc)).toThrow(/nichts zu buchen/);
  });

  it('fehlendes Pflichtkonto bricht ab', () => {
    const d = data({ nbu: 0 }, {}, { bank: '' });
    expect(() => payrollEntries(calcMonth(d, YM), payrollAccounts(d))).toThrow(/kein Konto «Auszahlung»/);
  });
});
