import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { BexioAccounts, Company, Payee } from '../types';
import { useStore } from '../store';
import { DEFAULT_BEXIO_ACCOUNTS, DEFAULT_KM_RATE } from '../expenses';
import { fmtIban, ibanValid, isQrIban, normIban } from '../swissqr';

function Field({ label, value, onChange, placeholder, isDark }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  isDark: boolean;
}) {
  const inputCls = isDark
    ? 'bg-white/5 border-white/10 text-white placeholder-white/20 focus:border-white/30'
    : 'bg-black/5 border-black/10 text-black placeholder-black/20 focus:border-black/30';
  return (
    <div>
      <label className={`block text-[10px] uppercase tracking-wider mb-1 ${isDark ? 'text-white/40' : 'text-black/40'}`}>{label}</label>
      <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
        className={`w-full text-xs px-3 py-2 rounded border outline-none transition-colors ${inputCls}`} />
    </div>
  );
}

export default function CompanyView() {
  const { company, setCompany, isDark } = useStore();
  const [f, setF] = useState<Company>(company);
  const [saved, setSaved] = useState(false);

  // Kept as text while typing so decimals like "8.4" can be entered
  const [hoursStr, setHoursStr] = useState('');
  const [vacationStr, setVacationStr] = useState('');
  const [kmRateStr, setKmRateStr] = useState('');
  const [allowanceStr, setAllowanceStr] = useState('');
  useEffect(() => {
    setF(company);
    setHoursStr(company.hoursPerDay != null ? String(company.hoursPerDay) : '');
    setVacationStr(company.vacationDays != null ? String(company.vacationDays) : '');
    setKmRateStr(company.kmRate != null ? String(company.kmRate) : '');
    setAllowanceStr(company.expenseAllowance != null ? String(company.expenseAllowance) : '');
  }, [company]);

  const payee: Payee = f.payee ?? { name: '', iban: '', street: '', zip: '', city: '' };
  const setPayee = (k: keyof Payee, v: string) => setF(prev => ({ ...prev, payee: { ...payee, [k]: v } }));
  const ibanIssue = !payee.iban.trim() ? null
    : !ibanValid(payee.iban) ? 'IBAN ungültig'
    : isQrIban(payee.iban) ? 'QR-IBAN nicht möglich – normale IBAN verwenden' : null;

  const bexio: BexioAccounts = { ...DEFAULT_BEXIO_ACCOUNTS, ...f.bexio };
  // Only the current fields are kept (drops keys of older versions)
  const setBexio = (k: keyof BexioAccounts, v: string) =>
    setF(prev => ({ ...prev, bexio: { expense: bexio.expense, credit: bexio.credit, [k]: v.trim() } }));

  const setAddr = (k: keyof Company['address'], v: string) =>
    setF(prev => ({ ...prev, address: { ...prev.address, [k]: v } }));

  const num = (str: string) => {
    const t = str.trim().replace(/['’\s]/g, '').replace(',', '.');
    return t === '' ? undefined : Math.max(0, Number(t) || 0);
  };

  const save = async () => {
    await setCompany({
      ...f,
      hoursPerDay: num(hoursStr),
      vacationDays: num(vacationStr),
      kmRate: num(kmRateStr),
      expenseAllowance: num(allowanceStr),
      payee: payee.name.trim() || payee.iban.trim()
        ? { ...payee, name: payee.name.trim(), iban: payee.iban.trim() ? fmtIban(normIban(payee.iban)) : '' }
        : undefined,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const btnPrimary = isDark ? 'bg-white text-black hover:bg-white/90' : 'bg-black text-white hover:bg-black/80';

  return (
    <div className="p-6 max-w-2xl mx-auto">
      <h2 className={`text-sm font-semibold uppercase tracking-widest mb-6 ${isDark ? 'text-white/50' : 'text-black/50'}`}>Eigene Firma</h2>

      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Firmenname" value={f.name} onChange={v => setF(p => ({ ...p, name: v }))} placeholder="Meine AG" isDark={isDark} />
          <Field label="UID" value={f.uid} onChange={v => setF(p => ({ ...p, uid: v }))} placeholder="CHE-123.456.789" isDark={isDark} />
        </div>
        <Field label="IBAN" value={f.iban} onChange={v => setF(p => ({ ...p, iban: v }))} placeholder="CH93 0076 2011 6238 5295 7" isDark={isDark} />
        <div className="grid grid-cols-3 gap-3">
          <div className="col-span-2">
            <Field label="Strasse" value={f.address.street} onChange={v => setAddr('street', v)} placeholder="Musterstrasse 1" isDark={isDark} />
          </div>
          <Field label="PLZ" value={f.address.zip} onChange={v => setAddr('zip', v)} placeholder="8000" isDark={isDark} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ort" value={f.address.city} onChange={v => setAddr('city', v)} placeholder="Zürich" isDark={isDark} />
          <Field label="Land" value={f.address.country} onChange={v => setAddr('country', v)} placeholder="CH" isDark={isDark} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="E-Mail" value={f.email} onChange={v => setF(p => ({ ...p, email: v }))} placeholder="info@firma.ch" isDark={isDark} />
          <Field label="Telefon" value={f.phone} onChange={v => setF(p => ({ ...p, phone: v }))} placeholder="+41 44 000 00 00" isDark={isDark} />
        </div>

        <div className={`text-[10px] uppercase tracking-wider pt-2 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Arbeitszeit</div>
        <div className="grid grid-cols-3 gap-3 items-end">
          <div>
            <label className={`block text-[10px] uppercase tracking-wider mb-1 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Firmenstart</label>
            <input type="date" value={f.startDate ?? ''}
              onChange={e => setF(p => ({ ...p, startDate: e.target.value || undefined }))}
              className={`w-full text-xs px-3 py-2 rounded border outline-none transition-colors ${
                isDark ? 'bg-white/5 border-white/10 text-white focus:border-white/30 [color-scheme:dark]' : 'bg-black/5 border-black/10 text-black focus:border-black/30'
              }`} />
          </div>
          <Field label="Stunden pro Arbeitstag" value={hoursStr} onChange={setHoursStr} placeholder="8.4" isDark={isDark} />
          <Field label="Ferientage pro Jahr" value={vacationStr} onChange={setVacationStr} placeholder="25" isDark={isDark} />
        </div>
        <p className={`text-[11px] -mt-2 ${isDark ? 'text-white/35' : 'text-black/35'}`}>
          Vor dem Firmenstart werden weder Soll-Arbeitszeit noch Umsatzziele gerechnet.
          Soll pro Arbeitstag (Mo–Fr); Ferien, Krank und Feiertage reduzieren das Soll.
          Ende Jahr werden die bezogenen Ferien mit dem Anspruch verglichen: nicht bezogene Tage
          kommen als Überzeit dazu, zu viel bezogene werden von der Überzeit abgezogen (Tage × Stunden pro Arbeitstag).
          Im Startjahr gilt der Anspruch anteilig.
        </p>

        <div className={`text-[10px] uppercase tracking-wider pt-2 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Spesen</div>
        <div className="grid grid-cols-3 gap-3 items-end">
          <Field label="Kilometersatz (CHF/km)" value={kmRateStr} onChange={setKmRateStr} placeholder={String(DEFAULT_KM_RATE)} isDark={isDark} />
          <Field label="Pauschale / Monat (CHF)" value={allowanceStr} onChange={setAllowanceStr} placeholder="600" isDark={isDark} />
          <div>
            <label className={`block text-[10px] uppercase tracking-wider mb-1 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Pauschale ab</label>
            <input type="month" value={f.expenseAllowanceFrom ?? ''}
              onChange={e => setF(p => ({ ...p, expenseAllowanceFrom: e.target.value || undefined }))}
              className={`w-full text-xs px-3 py-2 rounded border outline-none transition-colors ${
                isDark ? 'bg-white/5 border-white/10 text-white focus:border-white/30 [color-scheme:dark]' : 'bg-black/5 border-black/10 text-black focus:border-black/30'
              }`} />
          </div>
        </div>
        <p className={`text-[11px] -mt-2 ${isDark ? 'text-white/35' : 'text-black/35'}`}>
          Der Kilometersatz wird bei jeder neuen Autofahrt übernommen; bestehende Fahrten behalten ihren Satz.
          Ausbezahlte Monate behalten die Pauschale, mit der sie abgeschlossen wurden.
        </p>

        <div className={`text-[10px] uppercase tracking-wider pt-2 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Spesen-Auszahlung an (QR-Code)</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Name Kontoinhaber" value={payee.name} onChange={v => setPayee('name', v)} placeholder="Vorname Nachname" isDark={isDark} />
          <div>
            <Field label="IBAN Privatkonto" value={payee.iban} onChange={v => setPayee('iban', v)} placeholder="CH00 0000 0000 0000 0000 0" isDark={isDark} />
            {ibanIssue && <div className="text-[11px] text-red-400 mt-1">{ibanIssue}</div>}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Strasse" value={payee.street} onChange={v => setPayee('street', v)} placeholder={f.address.street || 'wie Firma'} isDark={isDark} />
          <Field label="PLZ" value={payee.zip} onChange={v => setPayee('zip', v)} placeholder={f.address.zip || 'wie Firma'} isDark={isDark} />
          <Field label="Ort" value={payee.city} onChange={v => setPayee('city', v)} placeholder={f.address.city || 'wie Firma'} isDark={isDark} />
        </div>
        <p className={`text-[11px] -mt-2 ${isDark ? 'text-white/35' : 'text-black/35'}`}>
          Daraus entsteht pro Monat ein Swiss-QR-Code, den du im E-Banking der Firma scannst. Leere Adressfelder übernehmen die Firmenadresse.
        </p>

        <div className={`text-[10px] uppercase tracking-wider pt-2 ${isDark ? 'text-white/40' : 'text-black/40'}`}>Spesen-Buchung in bexio (Kontonummern)</div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Soll (Spesenaufwand)" value={bexio.expense} onChange={v => setBexio('expense', v)} placeholder="5832" isDark={isDark} />
          <Field label="Haben (Verbindlichkeit)" value={bexio.credit} onChange={v => setBexio('credit', v)} placeholder="2100" isDark={isDark} />
        </div>
        <p className={`text-[11px] -mt-2 ${isDark ? 'text-white/35' : 'text-black/35'}`}>
          Pro Monat eine Buchung Soll Spesenaufwand / Haben Verbindlichkeit, mit Spesenabrechnung und Belegen als Anhang.
          Die Überweisung aufs Privatkonto ordnest du über die Bank-Integration in bexio der Verbindlichkeit zu.
          Saldosteuersatz: Spesen werden ohne Vorsteuer gebucht. Verbindung unter Admin → bexio.
        </p>

        <div className="pt-2">
          <button onClick={save}
            className={`flex items-center gap-2 text-xs px-4 py-2 rounded font-semibold transition-all ${btnPrimary}`}>
            {saved ? <><Check size={12} /> Gespeichert</> : 'Speichern'}
          </button>
        </div>
      </div>
    </div>
  );
}
