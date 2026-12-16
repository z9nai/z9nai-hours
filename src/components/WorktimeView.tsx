import React, { useEffect, useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, TreePalm } from 'lucide-react';
import { useStore } from '../store';
import { AbsenceType } from '../types';
import { clientColorClasses } from '../colors';
import { INTERNAL_ID, withInternal } from '../internal';
import { ABSENCE_ORDER, ABSENCE_TYPES, absenceDays, vacationEntitlement, vacationTaken } from '../absences';
import {
  Absences, BarSeries, LegendItem, MONTH_NAMES, MONTH_SHORT, MonthBar, MonthlyChart, Range, RangePicker, Theme, TipRow, Tooltip, YM,
  chartTheme, fmtDays, fmtIso, fmtYm, monthState, niceTicks, parseMins, rangeMonths, useWidth, workdays,
} from './charts';

const fmtH = (h: number) => `${h.toLocaleString('de-CH', { maximumFractionDigits: 1 })} h`;
const fmtSigned = (h: number) => `${h > 0.05 ? '+' : h < -0.05 ? '−' : ''}${fmtH(Math.abs(h))}`;
const fmtAxisH = (v: number) => `${Math.round(v)}`;

// Remembered per browser: hide non-billable (Intern) hours
const LS_HIDE_INTERNAL = 'worktime.hideInternal';
const readHideInternal = () => { try { return localStorage.getItem(LS_HIDE_INTERNAL) === '1'; } catch { return false; } };

// Absent working days (Mon–Fri) per type in a month
function absentByType(off: Absences, { y, m }: YM): Partial<Record<AbsenceType, number>> {
  const prefix = `${y}-${String(m).padStart(2, '0')}-`;
  const out: Partial<Record<AbsenceType, number>> = {};
  for (const [iso, list] of Object.entries(off)) {
    if (!iso.startsWith(prefix)) continue;
    const wd = new Date(iso + 'T00:00:00').getDay();
    if (wd === 0 || wd === 6) continue;
    for (const a of list) out[a.type] = (out[a.type] ?? 0) + absenceDays([a]);
  }
  return out;
}

interface MonthInfo extends MonthBar {
  workdays: number;     // without absences
  sollToDate: number;
  saldo: number | null; // Ist − Soll (bis heute); null for future months
  absent: Partial<Record<AbsenceType, number>>;
  // December of a completed year: (vacation entitlement − Ferien taken) × hours per day
  vacation: { entitled: number; taken: number; adj: number } | null;
}

// Saldo of a month including the year-end vacation offset
const monthSaldo = (mi: MonthInfo) => (mi.saldo ?? 0) + (mi.vacation?.adj ?? 0);

// ── Cumulative Saldo (Über-/Unterzeit) ──
function SaldoChart({ months, theme, accent }: { months: MonthInfo[]; theme: Theme; accent: string }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 180, mt = 12, mb = 24, ml = 44, mr = 64;
  const plotW = Math.max(0, width - ml - mr), plotH = H - mt - mb;
  const n = months.length;
  const band = n > 0 ? plotW / n : 0;

  const cum: (number | null)[] = [];
  let acc = 0;
  months.forEach(mi => {
    if (mi.saldo == null) { cum.push(null); return; }
    acc += monthSaldo(mi); cum.push(acc);
  });
  const vals = cum.filter((v): v is number => v != null);
  const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
  const st = niceTicks(Math.max(1, hi - lo));
  const step = st[1] - st[0];
  const tLo = Math.floor(lo / step) * step, tHi = Math.max(tLo + step, Math.ceil(hi / step) * step);
  const ticks: number[] = [];
  for (let v = tLo; v <= tHi + step * 0.001; v += step) ticks.push(Math.round(v * 1000) / 1000);
  const yOf = (v: number) => mt + plotH - ((v - tLo) / (tHi - tLo)) * plotH;
  const xOf = (i: number) => ml + band * i + band / 2;

  const idx = cum.map((v, i) => (v == null ? -1 : i)).filter(i => i >= 0);
  const linePts = idx.map(i => `${xOf(i)},${yOf(cum[i]!)}`);
  const last = idx[idx.length - 1];
  const area = idx.length > 0 ? `M${xOf(idx[0])},${yOf(0)} L${linePts.join(' L')} L${xOf(last)},${yOf(0)} Z` : '';
  const muted = theme.isDark ? 'text-white/40' : 'text-black/40';

  return (
    <div ref={ref} className="relative" onMouseLeave={() => setHover(null)}>
      {width > 0 && (
        <svg width={width} height={H} className="block"
          onMouseMove={e => {
            const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
            const i = Math.floor((e.clientX - r.left - ml) / band);
            setHover(i >= 0 && i < n && cum[i] != null ? i : null);
          }}>
          {ticks.map(t => (
            <g key={t}>
              <line x1={ml} x2={ml + plotW} y1={yOf(t)} y2={yOf(t)} stroke={t === 0 ? theme.axisText : theme.grid} strokeWidth={1} shapeRendering="crispEdges" />
              <text x={ml - 8} y={yOf(t)} dy="0.32em" textAnchor="end" fontSize={10} fill={theme.axisText}>{t > 0 ? '+' : ''}{fmtAxisH(t)}</text>
            </g>
          ))}
          {months.map((mi, i) => (
            <text key={i} x={xOf(i)} y={H - 8} textAnchor="middle" fontSize={10}
              fill={mi.state === 'current' ? theme.ink : theme.axisText} fontWeight={mi.state === 'current' ? 600 : 400}>
              {MONTH_SHORT[mi.ym.m - 1]}
            </text>
          ))}
          {hover != null && (
            <line x1={xOf(hover)} x2={xOf(hover)} y1={mt} y2={mt + plotH} stroke={theme.axisText} strokeWidth={1} shapeRendering="crispEdges" />
          )}
          {area && <path d={area} fill={accent} fillOpacity={0.1} />}
          {linePts.length > 0 && (
            <polyline points={linePts.join(' ')} fill="none" stroke={accent} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          )}
          {last != null && (
            <>
              <circle cx={xOf(last)} cy={yOf(cum[last]!)} r={4} fill={accent} stroke={theme.surface} strokeWidth={2} />
              <text x={xOf(last) + 8} y={yOf(cum[last]!)} dy="0.32em" fontSize={10} fill={theme.ink} fontWeight={600}>
                {fmtSigned(cum[last]!)}
              </text>
            </>
          )}
          {hover != null && hover !== last && (
            <circle cx={xOf(hover)} cy={yOf(cum[hover]!)} r={4} fill={accent} stroke={theme.surface} strokeWidth={2} />
          )}
        </svg>
      )}
      {hover != null && months[hover] && (() => {
        const mi = months[hover];
        return (
          <Tooltip x={xOf(hover)} width={width} isDark={theme.isDark}>
            <div className="font-semibold mb-1">{MONTH_NAMES[mi.ym.m - 1]} {mi.ym.y}{mi.state === 'current' ? ' (bis heute)' : ''}</div>
            <TipRow label="Ist" value={fmtH(mi.actual)} muted={muted} />
            <TipRow label="Soll" value={fmtH(mi.sollToDate)} muted={muted} />
            <TipRow label="Saldo Monat" value={fmtSigned(mi.saldo ?? 0)} />
            {mi.vacation && <TipRow label={`Ferienabgleich ${mi.ym.y}`} value={fmtSigned(mi.vacation.adj)} />}
            <TipRow label="Saldo kumuliert" value={fmtSigned(cum[hover]!)} strong />
          </Tooltip>
        );
      })()}
    </div>
  );
}

export default function WorktimeView() {
  const { clients, company, isDark, entries, readMonthEntries, absences: off } = useStore();
  const now = new Date();
  const cy = now.getFullYear(), cm = now.getMonth() + 1, today = now.getDate();
  const [range, setRange] = useState<Range>('6');
  const start = company.startDate ?? ''; // nothing before the company start counts
  const [from, setFrom] = useState(start ? start.slice(0, 7) : `${cy}-01`);
  const [to, setTo] = useState(`${cy}-${String(cm).padStart(2, '0')}`);
  const [hideInternal, setHideInternal] = useState(readHideInternal);
  const toggleHideInternal = (v: boolean) => {
    setHideInternal(v);
    try { localStorage.setItem(LS_HIDE_INTERNAL, v ? '1' : '0'); } catch { /* storage unavailable */ }
  };

  const months = useMemo(() => rangeMonths(range, cy, cm, from, to), [range, cy, cm, from, to]);
  const stateOf = (ym: YM) => monthState(ym, cy, cm);
  const hpd = company.hoursPerDay ?? 0;
  const vacDays = company.vacationDays;
  const todayIso = `${cy}-${String(cm).padStart(2, '0')}-${String(today).padStart(2, '0')}`;

  // clientId → hours per month (aligned to `months`), tagged with the range
  // it was computed for so a range switch never mixes old and new arrays
  const monthsKey = months.map(ym => `${ym.y}-${ym.m}`).join(',');
  const [loaded, setLoaded] = useState<{ key: string; data: Record<string, number[]> } | null>(null);
  const loading = loaded?.key !== monthsKey;
  const hours = loading ? {} : loaded!.data;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out: Record<string, number[]> = {};
      for (let i = 0; i < months.length; i++) {
        if (stateOf(months[i]) === 'future') continue;
        const es = await readMonthEntries(months[i].y, months[i].m);
        for (const e of es) {
          if (e.date < start) continue;
          const arr = out[e.clientId] ??= months.map(() => 0);
          arr[i] += (parseMins(e.endTime) - parseMins(e.startTime)) / 60;
        }
      }
      if (!cancelled) setLoaded({ key: monthsKey, data: out });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, entries, readMonthEntries, start]);

  // Hours per month since the company start (or January without one),
  // independent of the chosen range: basis of the net balance in the Ferien card
  const sinceMonths = useMemo(() => {
    let y = start ? Number(start.slice(0, 4)) : cy, m = start ? Number(start.slice(5, 7)) : 1;
    const out: YM[] = [];
    while ((y < cy || (y === cy && m <= cm)) && out.length < 240) {
      out.push({ y, m });
      if (++m > 12) { m = 1; y++; }
    }
    return out;
  }, [start, cy, cm]);
  const sinceKey = sinceMonths.map(ym => `${ym.y}-${ym.m}`).join(',');
  const [since, setSince] = useState<{ key: string; data: { all: number; internal: number }[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const out = sinceMonths.map(() => ({ all: 0, internal: 0 }));
      for (let i = 0; i < sinceMonths.length; i++) {
        const es = await readMonthEntries(sinceMonths[i].y, sinceMonths[i].m);
        for (const e of es) {
          if (e.date < start) continue;
          const h = (parseMins(e.endTime) - parseMins(e.startTime)) / 60;
          out[i].all += h;
          if (e.clientId === INTERNAL_ID) out[i].internal += h;
        }
      }
      if (!cancelled) setSince({ key: sinceKey, data: out });
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sinceKey, entries, readMonthEntries, start]);

  // Fixed client order, non-billable "Intern" after the clients; bookings
  // without a known client are grouped last
  const allClients = withInternal(clients);
  const hasInternal = (hours[INTERNAL_ID] ?? []).some(v => v > 0);
  const unknownIds = Object.keys(hours).filter(id => !allClients.some(c => c.id === id));
  const series: BarSeries[] = [
    ...allClients.map(c => ({ id: c.id, name: c.name, color: c.color, values: hours[c.id] ?? [] })),
    ...(unknownIds.length > 0 ? [{
      id: '__none', name: 'Ohne Kunde', color: '',
      values: months.map((_, i) => unknownIds.reduce((sum, id) => sum + hours[id][i], 0)),
    }] : []),
  ].filter(s => s.values.some(v => v > 0) && !(hideInternal && s.id === INTERNAL_ID));

  const wdTotal = workdays(cy, cm, off, undefined, start);
  const wdElapsed = workdays(cy, cm, off, today, start);
  const pace = wdTotal > 0 ? wdElapsed / wdTotal : 1;

  const monthInfos: MonthInfo[] = months.map((ym, i) => {
    const state = stateOf(ym);
    const actual = state === 'future' ? 0 : series.reduce((s, x) => s + (x.values[i] ?? 0), 0);
    const wd = workdays(ym.y, ym.m, off, undefined, start);
    const soll = hpd * wd;
    const sollToDate = state === 'current' ? hpd * wdElapsed : soll;
    const beforeStart = !!start && `${ym.y}-${String(ym.m).padStart(2, '0')}-31` < start;
    let vacation: MonthInfo['vacation'] = null;
    if (ym.m === 12 && state === 'past' && hpd > 0 && vacDays != null && !beforeStart) {
      const entitled = vacationEntitlement(ym.y, vacDays, start);
      const { taken } = vacationTaken(off, ym.y, start);
      vacation = { entitled, taken, adj: (entitled - taken) * hpd };
    }
    return {
      ym, state, actual, target: soll, workdays: wd, sollToDate,
      saldo: state === 'future' || hpd <= 0 || beforeStart ? null : actual - sollToDate,
      forecast: state === 'current' && wdElapsed > 0 ? actual / pace : null,
      absent: absentByType(off, ym),
      vacation,
    };
  });

  // Overtime since the company start up to today, incl. the vacation offsets
  // of completed years; null while loading
  const totalSaldo = since?.key !== sinceKey || hpd <= 0 ? null : sinceMonths.reduce((sum, ym, i) => {
    const isCur = ym.y === cy && ym.m === cm;
    const ist = since.data[i].all - (hideInternal ? since.data[i].internal : 0);
    const soll = hpd * (isCur ? wdElapsed : workdays(ym.y, ym.m, off, undefined, start));
    let adj = 0;
    if (ym.m === 12 && !isCur && vacDays != null) {
      adj = (vacationEntitlement(ym.y, vacDays, start) - vacationTaken(off, ym.y, start).taken) * hpd;
    }
    return sum + ist - soll + adj;
  }, 0);

  const cur = monthInfos.find(m => m.state === 'current');
  const elapsed = monthInfos.filter(m => m.state !== 'future');
  const rangeIst = elapsed.reduce((s, m) => s + m.actual, 0);
  const rangeSoll = elapsed.reduce((s, m) => s + m.sollToDate, 0);
  const rangeVacAdj = elapsed.reduce((s, m) => s + (m.vacation?.adj ?? 0), 0);
  const rangeSaldo = rangeIst - rangeSoll + rangeVacAdj;
  const rangeLabel = elapsed.length > 0 ? `${fmtYm(elapsed[0].ym)} – ${fmtYm(elapsed[elapsed.length - 1].ym)}` : '';
  const absentRange: Partial<Record<AbsenceType, number>> = {};
  for (const mi of monthInfos) for (const t of ABSENCE_ORDER) {
    if (mi.absent[t]) absentRange[t] = (absentRange[t] ?? 0) + mi.absent[t]!;
  }

  const theme = chartTheme(isDark);
  const accent = isDark ? '#60a5fa' : '#2563eb';
  const border = isDark ? 'border-white/8' : 'border-black/8';
  const muted = isDark ? 'text-white/35' : 'text-black/35';
  const strong = isDark ? 'text-white' : 'text-black';
  const soft = isDark ? 'text-white/60' : 'text-black/60';
  const headCls = `px-4 py-2 text-[10px] uppercase tracking-widest ${muted} ${isDark ? 'bg-white/2' : 'bg-black/2'}`;
  const statusGood = isDark ? 'text-emerald-400' : 'text-emerald-600';
  const statusWarn = isDark ? 'text-red-400' : 'text-red-600'; // not amber: that's a client color
  const saldoCls = (v: number) => (v >= -0.05 ? statusGood : statusWarn);

  const curIst = cur?.actual ?? 0;
  const curSoll = cur?.target ?? 0;
  const curSollToDate = cur?.sollToDate ?? 0;
  const curSaldo = curIst - curSollToDate;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {/* Header + filters */}
      <div className="flex items-center justify-between mb-6 flex-wrap gap-3">
        <h2 className={`text-sm font-semibold uppercase tracking-widest ${isDark ? 'text-white/50' : 'text-black/50'}`}>
          Arbeitszeit
        </h2>
        <div className="flex items-center gap-4 flex-wrap">
          <label className={`flex items-center gap-2 text-xs cursor-pointer ${isDark ? 'text-white/70' : 'text-black/70'}`}>
            <input type="checkbox" checked={hideInternal} onChange={e => toggleHideInternal(e.target.checked)}
              className="accent-blue-500" />
            Nicht verrechenbare ausblenden
          </label>
          <RangePicker range={range} setRange={setRange} from={from} setFrom={setFrom} to={to} setTo={setTo} cy={cy} isDark={isDark} />
        </div>
      </div>

      {hpd <= 0 && (
        <div className={`rounded-xl border px-4 py-3 mb-6 text-xs ${isDark ? 'border-blue-500/20 bg-blue-950/30 text-blue-300/80' : 'border-blue-200 bg-blue-50 text-blue-700/80'}`}>
          Noch keine Soll-Arbeitszeit erfasst — im Tab «Firma» die Stunden pro Arbeitstag eingeben.
        </div>
      )}

      {/* ── Stat tiles ── */}
      <div className="grid grid-cols-3 gap-3 mb-6">
        <div className={`rounded-xl border ${border} px-4 py-3`}>
          <div className={`text-[10px] uppercase tracking-widest ${muted}`}>{MONTH_NAMES[cm - 1]} bisher</div>
          <div className={`text-xl font-semibold mt-1 ${strong}`}>{fmtH(curIst)}</div>
          <div className={`text-[11px] mt-0.5 ${muted}`}>
            {hpd > 0 ? <>Soll Monat {fmtH(curSoll)} · {fmtDays(wdTotal)} Arbeitstage</> : 'kein Soll'}
          </div>
          {hpd > 0 && curSoll > 0 && (
            <div className={`relative h-1.5 rounded-full mt-3 ${isDark ? 'bg-white/8' : 'bg-black/8'}`}>
              <div className="h-full rounded-full" style={{ width: `${Math.min(curIst / curSoll, 1) * 100}%`, background: accent }} />
              <div className={`absolute -top-1 w-0.5 h-3.5 rounded-full ${isDark ? 'bg-white/70' : 'bg-black/70'}`}
                style={{ left: `calc(${Math.min(curSollToDate / curSoll, 1) * 100}% - 1px)` }} title="Soll bis heute" />
            </div>
          )}
          {hpd > 0 && (
            <div className="flex items-center flex-wrap gap-x-1 text-[11px] mt-2">
              <span className={`flex items-center gap-1 whitespace-nowrap ${saldoCls(curSaldo)}`}>
                {curSaldo >= -0.05 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {fmtSigned(curSaldo)}
              </span>
              <span className={`whitespace-nowrap ${muted}`}>· Soll heute {fmtH(curSollToDate)}</span>
            </div>
          )}
        </div>
        <div className={`rounded-xl border ${border} px-4 py-3`}>
          <div className={`text-[10px] uppercase tracking-widest ${muted}`}>Saldo {rangeLabel}</div>
          <div className={`text-xl font-semibold mt-1 ${hpd > 0 ? saldoCls(rangeSaldo) : strong}`}>
            {hpd > 0 ? fmtSigned(rangeSaldo) : '—'}
          </div>
          <div className={`text-[11px] mt-0.5 ${muted}`}>
            Ist {fmtH(rangeIst)} · Soll {fmtH(rangeSoll)}
            {rangeVacAdj !== 0 && <> · Ferien {fmtSigned(rangeVacAdj)}</>}
          </div>
          <div className={`text-[11px] mt-2 ${muted}`}>
            {hpd > 0 ? (rangeSaldo >= -0.05 ? 'Überzeit (bis heute)' : 'Unterzeit (bis heute)') : ''}
          </div>
        </div>
        <div className={`rounded-xl border ${border} px-4 py-3`}>
          <div className={`text-[10px] uppercase tracking-widest ${muted}`}>Abwesenheiten Zeitraum</div>
          <div className="mt-1.5 space-y-1">
            {ABSENCE_ORDER.map(t => {
              const cfg = ABSENCE_TYPES[t];
              const Icon = cfg.icon;
              return (
                <div key={t} className="flex items-center gap-2 text-xs">
                  <Icon size={12} className={isDark ? cfg.text : cfg.textLight} />
                  <span className={`flex-1 ${soft}`}>{cfg.label}</span>
                  <span className={`tabular-nums ${strong}`}>{fmtDays(absentRange[t] ?? 0)} T.</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Vacation of the current year ── */}
      {vacDays != null && (() => {
        const entitled = vacationEntitlement(cy, vacDays, start);
        const { taken, planned } = vacationTaken(off, cy, start, todayIso);
        const open = entitled - taken - planned;
        const pct = (v: number) => `${entitled > 0 ? Math.min(v / entitled, 1) * 100 : 0}%`;
        const cfg = ABSENCE_TYPES.ferien;
        return (
          <div className={`rounded-xl border ${border} px-4 py-3 mb-6`}>
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className={`flex items-center gap-1.5 text-[10px] uppercase tracking-widest ${muted}`}>
                <TreePalm size={12} className={isDark ? cfg.text : cfg.textLight} /> Ferien {cy}
              </div>
              <div className={`text-[11px] ${muted}`}>
                Anspruch {fmtDays(entitled)} T.{start.startsWith(String(cy)) && entitled !== vacDays ? ' (anteilig)' : ''}
              </div>
            </div>
            <div className={`flex h-1.5 rounded-full overflow-hidden mt-3 ${isDark ? 'bg-white/8' : 'bg-black/8'}`}>
              <div className="h-full" style={{ width: pct(taken), background: accent }} />
              <div className="h-full" style={{ width: pct(planned), background: accent, opacity: 0.35 }} />
            </div>
            <div className="flex items-center justify-between flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
              <span className={soft}>
                <span className={`font-semibold ${strong}`}>{fmtDays(taken)}</span> bezogen
                {planned > 0 && <> · <span className={`font-semibold ${strong}`}>{fmtDays(planned)}</span> geplant</>}
                {' · '}<span className={`font-semibold ${open < 0 ? statusWarn : strong}`}>{fmtDays(Math.abs(open))}</span>
                {open < 0 ? ' zu viel' : ' offen'}
              </span>
              {hpd > 0 && (
                <span className={muted}>
                  Abgleich Ende Jahr <span className={`font-medium ${saldoCls(open * hpd)}`}>{fmtSigned(open * hpd)}</span>
                </span>
              )}
            </div>
            {hpd > 0 && (
              <div className={`flex items-center justify-between flex-wrap gap-x-4 gap-y-1 mt-2.5 pt-2.5 border-t ${border} text-xs`}>
                <span className={soft}>
                  Überzeit{sinceMonths.length > 0 && ` seit ${fmtYm(sinceMonths[0])}`}{' '}
                  <span className={`font-medium tabular-nums ${totalSaldo == null ? muted : saldoCls(totalSaldo)}`}>
                    {totalSaldo == null ? '…' : fmtSigned(totalSaldo)}
                  </span>
                  {' · '}Ferienabgleich{' '}
                  <span className={`font-medium tabular-nums ${saldoCls(open * hpd)}`}>{fmtSigned(open * hpd)}</span>
                </span>
                <span className={muted} title="Überzeit bis heute plus Ferienabgleich Ende Jahr (inkl. geplanter Ferien)">
                  Netto{' '}
                  <span className={`font-semibold tabular-nums ${totalSaldo == null ? muted : saldoCls(totalSaldo + open * hpd)}`}>
                    {totalSaldo == null ? '…' : fmtSigned(totalSaldo + open * hpd)}
                  </span>
                </span>
              </div>
            )}
          </div>
        );
      })()}

      {/* ── Monthly hours ── */}
      <div className={`rounded-xl border ${border} mb-6`}>
        <div className={`flex items-center justify-between rounded-t-xl ${headCls}`}>
          <span>Stunden pro Monat</span>
          <span className="flex items-center gap-3 normal-case tracking-normal flex-wrap justify-end">
            {series.length > 1 && series.map(s => (
              <LegendItem key={s.id} kind="dot" color={clientColorClasses(s.color).swatch} label={s.name} className={soft} />
            ))}
            {hpd > 0 && <LegendItem kind="line" color={theme.ink} label="Soll" className={soft} />}
            {cur && <LegendItem kind="box" color={isDark ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.15)'} label="Hochrechnung" className={soft} />}
          </span>
        </div>
        <div className="px-2 py-3">
          {loading ? <div className={`h-[220px] text-xs flex items-center justify-center ${muted}`}>Lade…</div>
            : <MonthlyChart months={monthInfos} series={series} theme={theme} fmt={fmtH} axisFmt={fmtAxisH}
                targetLabel="Soll" pctLabel="Erfüllt" />}
        </div>
      </div>

      {/* ── Cumulative saldo ── */}
      {hpd > 0 && (
        <div className={`rounded-xl border ${border} mb-6`}>
          <div className={`flex items-center justify-between rounded-t-xl ${headCls}`}>
            <span>Saldo kumuliert (Über-/Unterzeit)</span>
          </div>
          <div className="px-2 py-3">
            {loading ? <div className={`h-[180px] text-xs flex items-center justify-center ${muted}`}>Lade…</div>
              : <SaldoChart months={monthInfos} theme={theme} accent={accent} />}
          </div>
        </div>
      )}

      {/* ── Per-month table ── */}
      <div className={`rounded-xl border ${border} overflow-hidden`}>
        <div className={headCls}>Monatsübersicht</div>
        <table className="w-full">
          <thead>
            <tr className={`text-[10px] uppercase tracking-wider ${muted}`}>
              <th className="px-4 py-2 text-left font-normal">Monat</th>
              <th className="px-2 py-2 text-right font-normal">Arbeitstage</th>
              <th className="px-2 py-2 text-left font-normal">Abwesend</th>
              <th className="px-2 py-2 text-right font-normal">Soll</th>
              <th className="px-2 py-2 text-right font-normal">Ist</th>
              <th className="px-2 py-2 text-right font-normal">Saldo</th>
              <th className="px-4 py-2 text-right font-normal">Kumuliert</th>
            </tr>
          </thead>
          <tbody>
            {(() => {
              let acc = 0;
              return monthInfos.map(mi => {
                if (mi.saldo != null) acc += mi.saldo;
                const accMonth = acc;
                if (mi.vacation) acc += mi.vacation.adj;
                const absent = ABSENCE_ORDER.filter(t => mi.absent[t]);
                const cfgF = ABSENCE_TYPES.ferien;
                return (
                  <React.Fragment key={`${mi.ym.y}-${mi.ym.m}`}>
                  <tr className={`border-t ${border} ${mi.state === 'future' ? 'opacity-40' : ''}`}>
                    <td className={`px-4 py-2 text-xs ${mi.state === 'current' ? `font-semibold ${strong}` : soft}`}>
                      {MONTH_NAMES[mi.ym.m - 1]} {mi.ym.y}
                    </td>
                    <td className={`px-2 py-2 text-xs text-right tabular-nums ${soft}`}>
                      {mi.state === 'current' ? `${fmtDays(wdElapsed)}/${fmtDays(mi.workdays)}` : fmtDays(mi.workdays)}
                    </td>
                    <td className="px-2 py-2 text-xs">
                      <span className="flex items-center gap-2">
                        {absent.length === 0 && <span className={muted}>—</span>}
                        {absent.map(t => {
                          const cfg = ABSENCE_TYPES[t];
                          const Icon = cfg.icon;
                          return (
                            <span key={t} className={`flex items-center gap-0.5 tabular-nums ${soft}`} title={cfg.label}>
                              <Icon size={11} className={isDark ? cfg.text : cfg.textLight} />{fmtDays(mi.absent[t]!)}
                            </span>
                          );
                        })}
                      </span>
                    </td>
                    <td className={`px-2 py-2 text-xs text-right tabular-nums ${soft}`}>{hpd > 0 ? fmtH(mi.sollToDate) : '—'}</td>
                    <td className={`px-2 py-2 text-xs text-right tabular-nums ${soft}`}>{mi.state === 'future' ? '—' : fmtH(mi.actual)}</td>
                    <td className={`px-2 py-2 text-xs text-right tabular-nums ${mi.saldo != null ? saldoCls(mi.saldo) : muted}`}>
                      {mi.saldo != null ? fmtSigned(mi.saldo) : '—'}
                    </td>
                    <td className={`px-4 py-2 text-xs text-right tabular-nums font-medium ${mi.saldo != null ? saldoCls(accMonth) : muted}`}>
                      {mi.saldo != null ? fmtSigned(accMonth) : '—'}
                    </td>
                  </tr>
                  {mi.vacation && (
                    <tr className={`border-t ${border} ${isDark ? 'bg-white/2' : 'bg-black/2'}`}>
                      <td className={`px-4 py-2 text-xs ${soft}`}>Ferienabgleich {mi.ym.y}</td>
                      <td />
                      <td className="px-2 py-2 text-xs" colSpan={3}>
                        <span className={`flex items-center gap-1 tabular-nums ${soft}`}>
                          <TreePalm size={11} className={isDark ? cfgF.text : cfgF.textLight} />
                          {fmtDays(mi.vacation.taken)} von {fmtDays(mi.vacation.entitled)} Tagen bezogen
                        </span>
                      </td>
                      <td className={`px-2 py-2 text-xs text-right tabular-nums ${saldoCls(mi.vacation.adj)}`}>{fmtSigned(mi.vacation.adj)}</td>
                      <td className={`px-4 py-2 text-xs text-right tabular-nums font-medium ${saldoCls(acc)}`}>{fmtSigned(acc)}</td>
                    </tr>
                  )}
                  </React.Fragment>
                );
              });
            })()}
          </tbody>
          {elapsed.length > 0 && (() => {
            // Total over the selected months up to today (future months don't count)
            const totWd = elapsed.reduce((s, mi) => s + (mi.state === 'current' ? wdElapsed : mi.workdays), 0);
            const totAbsent: Partial<Record<AbsenceType, number>> = {};
            for (const mi of elapsed) for (const t of ABSENCE_ORDER) {
              if (mi.absent[t]) totAbsent[t] = (totAbsent[t] ?? 0) + mi.absent[t]!;
            }
            const absent = ABSENCE_ORDER.filter(t => totAbsent[t]);
            const hasSaldo = elapsed.some(mi => mi.saldo != null);
            const totSaldo = elapsed.reduce((s, mi) => s + (mi.saldo ?? 0), 0);
            const totAcc = totSaldo + rangeVacAdj;
            return (
              <tfoot>
                <tr className={`border-t-2 ${border} font-semibold ${isDark ? 'bg-white/2' : 'bg-black/2'}`}>
                  <td className={`px-4 py-2 text-xs ${strong}`}>
                    Total{elapsed.length < monthInfos.length ? ' bis heute' : ''}
                  </td>
                  <td className={`px-2 py-2 text-xs text-right tabular-nums ${strong}`}>{fmtDays(totWd)}</td>
                  <td className="px-2 py-2 text-xs">
                    <span className="flex items-center gap-2">
                      {absent.length === 0 && <span className={muted}>—</span>}
                      {absent.map(t => {
                        const cfg = ABSENCE_TYPES[t];
                        const Icon = cfg.icon;
                        return (
                          <span key={t} className={`flex items-center gap-0.5 tabular-nums ${strong}`} title={cfg.label}>
                            <Icon size={11} className={isDark ? cfg.text : cfg.textLight} />{fmtDays(totAbsent[t]!)}
                          </span>
                        );
                      })}
                    </span>
                  </td>
                  <td className={`px-2 py-2 text-xs text-right tabular-nums ${strong}`}>{hpd > 0 ? fmtH(rangeSoll) : '—'}</td>
                  <td className={`px-2 py-2 text-xs text-right tabular-nums ${strong}`}>{fmtH(rangeIst)}</td>
                  <td className={`px-2 py-2 text-xs text-right tabular-nums ${hasSaldo ? saldoCls(totSaldo) : muted}`}>
                    {hasSaldo ? fmtSigned(totSaldo) : '—'}
                  </td>
                  <td className={`px-4 py-2 text-xs text-right tabular-nums ${hasSaldo ? saldoCls(totAcc) : muted}`}
                    title={rangeVacAdj !== 0 ? 'inkl. Ferienabgleich' : undefined}>
                    {hasSaldo ? fmtSigned(totAcc) : '—'}
                  </td>
                </tr>
              </tfoot>
            );
          })()}
        </table>
        <div className={`px-4 py-2 border-t ${border} text-[10px] ${muted}`}>
          Soll = Stunden pro Arbeitstag × Arbeitstage (Mo–Fr) ohne Ferien, Krank und Feiertage; im laufenden Monat bis heute.
          {vacDays != null && hpd > 0 && ' Nach Dezember wird die Differenz zwischen Ferienanspruch und bezogenen Ferien mit dem Saldo verrechnet.'}
          {start && ` Gezählt ab Firmenstart ${fmtIso(start)}.`}
          {hideInternal && hasInternal && ' Nicht verrechenbare Stunden (Intern) sind ausgeblendet und zählen nicht zum Ist.'}
        </div>
      </div>
    </div>
  );
}
