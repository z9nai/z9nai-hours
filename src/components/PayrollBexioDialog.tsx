import React, { useEffect, useMemo, useState } from 'react';
import { BookCheck, Landmark, X } from 'lucide-react';
import { useStore } from '../store';
import { calcMonth } from '../payroll';
import { PayrollPlan, payrollAccounts, payrollMonthLabel, payrollPlan } from '../payrollBooking';
import { fmtChf } from '../expenses';
import { bookLines, connectUrl, manualEntryExists, proxyHealth, tokenProblem } from '../bexio';

const pad = (n: number) => String(n).padStart(2, '0');
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const errText = (e: unknown) => e instanceof Error ? e.message : String(e);

// Preview of the salary booking of one month; sends it to bexio only on click
export default function PayrollBexioDialog({ ym, onClose }: { ym: string; onClose: () => void }) {
  const { isDark, payrollData, setPayrollData } = useStore();
  const month = payrollData.months[ym];
  const booked = month?.bexio;
  const paidAt = month?.paidAt;
  const calc = useMemo(() => calcMonth(payrollData, ym), [payrollData, ym]);
  const plan = useMemo((): PayrollPlan | string => {
    try { return payrollPlan(calc, payrollAccounts(payrollData)); } catch (e) { return errText(e); }
  }, [calc, payrollData]);

  const [proxy, setProxy] = useState<'checking' | 'ok' | string>('checking');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    proxyHealth().then(h => setProxy(tokenProblem(h) ?? 'ok')).catch(e => setProxy(errText(e)));
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(errText(e)); } finally { setStep(null); setBusy(false); }
  };

  const book = () => run(async () => {
    if (typeof plan === 'string' || !paidAt || booked) return;
    const r = await bookLines(paidAt, plan.entries, setStep);
    setPayrollData(d => ({
      ...d,
      months: { ...d.months, [ym]: { ...d.months[ym], bexio: { bookedAt: todayIso(), entryId: r.entryId, refNr: r.refNr, base: calc.base, payout: calc.payout } } },
    }));
  });

  // Booking again is only possible once the entry is gone in bexio and the user confirms
  const release = () => run(async () => {
    if (!booked) return;
    setStep('Buchung in bexio suchen…');
    if (await manualEntryExists(booked.entryId)) {
      throw new Error(`Die Buchung${booked.refNr ? ` ${booked.refNr}` : ''} existiert in bexio noch. Zuerst dort löschen (stornieren), dann hier erneut prüfen.`);
    }
    if (!confirm(`Die Buchung ist in bexio gelöscht. Lohn ${payrollMonthLabel(ym)} zum erneuten Buchen freigeben?`)) return;
    setPayrollData(d => {
      const { bexio: _, ...rest } = d.months[ym];
      return { ...d, months: { ...d.months, [ym]: rest } };
    });
  });

  // ── Theme ──
  const card = isDark ? 'bg-[#16171c] text-white border-white/10' : 'bg-white text-black border-black/10';
  const muted = isDark ? 'text-white/45' : 'text-black/45';
  const border = isDark ? 'border-white/10' : 'border-black/10';
  const btn = `flex items-center gap-1.5 text-xs px-3 py-1.5 rounded border transition-colors disabled:opacity-40 disabled:pointer-events-none ${
    isDark ? 'border-white/15 text-white/70 hover:border-white/35 hover:text-white' : 'border-black/15 text-black/70 hover:border-black/40 hover:text-black'
  }`;
  const primary = `flex items-center gap-1.5 text-xs px-4 py-1.5 rounded font-semibold transition-colors disabled:opacity-40 disabled:pointer-events-none ${
    isDark ? 'bg-white text-black hover:bg-white/90' : 'bg-black text-white hover:bg-black/80'
  }`;
  const changed = booked && (Math.abs(booked.base - calc.base) > 0.004 || Math.abs(booked.payout - calc.payout) > 0.004);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onMouseDown={() => !busy && onClose()}>
      <div className={`rounded-lg border shadow-2xl w-full max-w-[720px] max-h-full overflow-y-auto p-6 ${card}`} onMouseDown={e => e.stopPropagation()}>
        <div className="flex items-start justify-between mb-4">
          <div>
            <div className="text-sm font-semibold flex items-center gap-2"><Landmark size={14} /> bexio-Buchung Lohn {payrollMonthLabel(ym)}</div>
            <div className={`text-[11px] ${muted}`}>Lohnaufwand = Bruttolohn; Abzüge und Zulagen über Kontokorrente</div>
          </div>
          <button onClick={onClose} disabled={busy} className={`p-1 rounded ${muted} hover:opacity-100`}><X size={14} /></button>
        </div>

        {booked ? (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2 text-sky-500">
              <BookCheck size={14} /> In bexio gebucht am {fmtDate(booked.bookedAt)}
              {booked.refNr && <span className={muted}>· {booked.refNr}</span>}
            </div>
            <div className="tabular-nums">Brutto CHF {fmtChf(booked.base)} · Auszahlung CHF {fmtChf(booked.payout)}</div>
            {changed && <div className="text-amber-500">Achtung: Die aktuelle Abrechnung weicht von der Buchung ab.</div>}
            <div className={muted}>
              Erneut buchen: Buchung zuerst in bexio löschen, dann hier «Storno prüfen». Die App löscht in bexio nichts.
            </div>
          </div>
        ) : typeof plan === 'string' ? (
          <div className="text-xs text-red-400">{plan}</div>
        ) : (
          <div className="space-y-4 text-xs">
            <table className="w-full">
              <thead>
                <tr className={`text-[10px] uppercase tracking-wider ${muted}`}>
                  <th className="text-left font-normal py-1">Soll</th>
                  <th className="text-left font-normal">Haben</th>
                  <th className="text-left font-normal">Text</th>
                  <th className="text-right font-normal">CHF</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {plan.entries.map(e => (
                  <tr key={e.text} className={`border-t ${border}`}>
                    <td className="py-1.5 pr-3">{e.debit}</td><td className="pr-3">{e.credit}</td>
                    <td>{e.text}</td><td className="text-right whitespace-nowrap pl-3">{fmtChf(e.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className={`tabular-nums ${muted}`}>
              Kontrolle: Soll Lohnaufwand CHF {fmtChf(plan.salaryTotal)} = Brutto · Haben Auszahlungskonto CHF {fmtChf(plan.bankTotal)} = Auszahlung
            </div>
            {plan.skipped.length > 0 && (
              <div className="text-amber-500 space-y-0.5">
                <div>Ohne Konto, wird nicht gebucht (Firma bucht die Prämienrechnung direkt):</div>
                {plan.skipped.map(s => <div key={s.text}>· {s.text} CHF {fmtChf(s.amount)} – fehlt: {s.missing}</div>)}
              </div>
            )}
            {paidAt
              ? <div className={muted}>Buchungsdatum {fmtDate(paidAt)} (Zahlungsdatum)</div>
              : <div className="text-amber-500">Der Lohn ist noch nicht als ausbezahlt markiert – das Zahlungsdatum ist das Buchungsdatum.</div>}
            <div className={proxy === 'ok' ? 'text-emerald-500' : proxy === 'checking' ? muted : 'text-red-400'}>
              {proxy === 'ok' ? 'bexio-Proxy verbunden' : proxy === 'checking' ? 'Prüfe bexio-Proxy…' : proxy}
              {proxy.startsWith('Noch nicht mit bexio verbunden') && (
                <button className="ml-2 underline" onClick={() => window.open(connectUrl(), '_blank')}>Jetzt verbinden</button>
              )}
            </div>
          </div>
        )}

        {step && <div className={`mt-4 text-xs ${muted}`}>{step}</div>}
        {error && <div className="mt-4 text-xs text-red-400 break-words">{error}</div>}

        <div className={`flex items-center gap-2 mt-5 pt-4 border-t ${border}`}>
          {booked ? (
            <button className={btn} disabled={busy || proxy !== 'ok'} onClick={release}>Storno prüfen</button>
          ) : (
            <button className={primary} disabled={busy || proxy !== 'ok' || typeof plan === 'string' || !paidAt} onClick={book}>
              {busy ? 'Buche…' : 'In bexio buchen'}
            </button>
          )}
          <button className={`${btn} ml-auto`} disabled={busy} onClick={onClose}>Schliessen</button>
        </div>
      </div>
    </div>
  );
}
