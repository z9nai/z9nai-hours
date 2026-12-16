import React, { useState } from 'react';
import { Sun, Moon, FolderOpen, Clock, Users, Building2, BarChart2, Settings, TrendingUp, Timer, Wallet, Banknote } from 'lucide-react';
import { useStore } from './store';
import { TimeEntry } from './types';
import Calendar from './components/Calendar';
import EntryPopover from './components/EntryPanel';
import { blocksBooking } from './absences';
import { missingFields } from './required';
import ClientsView from './components/ClientsView';
import CompanyView from './components/CompanyView';
import ReportsView from './components/ReportsView';
import AdminView from './components/AdminView';
import RevenueView from './components/RevenueView';
import WorktimeView from './components/WorktimeView';
import ExpensesView from './components/ExpensesView';
import PayrollView from './components/PayrollView';

type View = 'calendar' | 'clients' | 'reports' | 'revenue' | 'worktime' | 'expenses' | 'payroll' | 'company' | 'admin';

type PanelEntry = Partial<TimeEntry> & { date: string; startTime: string; endTime: string };

function genId() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export default function App() {
  const { isDark, toggleTheme, dirHandle, savedHandleAvailable, pickDirectory, reconnectDirectory, clients, entries, addEntry, ioError, absences } = useStore();
  const [view, setViewRaw] = useState<View>('calendar');
  const [panelEntry, setPanelEntry] = useState<TimeEntry | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [nudge, setNudge] = useState(0); // blocked attempts to leave the open entry

  // The open entry may only be left once its client's required fields are filled in
  // (a deleted entry, no longer in the store, may always be left)
  const live = panelEntry && entries.find(e => e.id === panelEntry.id);
  const missing = live ? missingFields(live, clients.find(c => c.id === live.clientId)) : [];
  const canLeave = () => {
    if (missing.length === 0) return true;
    setNudge(n => n + 1);
    return false;
  };

  const openPanel = (entry: TimeEntry | null) => {
    setSelectedId(entry?.id ?? null);
    setPanelEntry(entry);
    setNudge(0);
  };

  const setView = (v: View) => { if (canLeave()) setViewRaw(v); };

  // Drag selection (or "Neuer Eintrag") creates the entry immediately — auto-save
  const handleSelect = (sel: PanelEntry) => {
    if (blocksBooking(absences[sel.date])) return; // full-day absence: no bookings
    if (!canLeave()) return;
    const entry: TimeEntry = {
      id: genId(),
      clientId: sel.clientId ?? (clients[0]?.id ?? ''),
      date: sel.date,
      startTime: sel.startTime,
      endTime: sel.endTime,
      project: sel.project ?? '',
      description: sel.description ?? '',
    };
    addEntry(entry);
    openPanel(entry);
  };

  const handleEditEntry = (entry: TimeEntry) => {
    if (entry.id === panelEntry?.id || !canLeave()) return;
    openPanel(entry);
  };

  // force: the entry was just deleted
  const handleClosePanel = (force?: boolean) => {
    if (force || canLeave()) openPanel(null);
  };

  const bg = isDark ? 'bg-[#0e0f11]' : 'bg-[#f5f4f0]';
  const border = isDark ? 'border-white/8' : 'border-black/8';
  const topBg = isDark ? 'bg-[#0c0d0f]' : 'bg-[#eae9e5]';
  const textBase = isDark ? 'text-white' : 'text-black';

  const navBtn = (v: View, Icon: React.ElementType, label: string) => (
    <button
      onClick={() => setView(v)}
      title={label}
      className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-xs whitespace-nowrap transition-colors ${
        view === v
          ? isDark ? 'bg-white/10 text-white' : 'bg-black/10 text-black'
          : isDark ? 'text-white/35 hover:text-white/70' : 'text-black/35 hover:text-black/70'
      }`}
    >
      <Icon size={13} />
      <span className="hidden xl:inline">{label}</span>
    </button>
  );

  return (
    <div className={`flex flex-col h-screen ${bg} ${textBase}`}>
      {/* Top bar */}
      <div className={`flex items-center gap-3 px-4 py-2 border-b ${border} ${topBg} flex-shrink-0`}>
        <a href="https://z9nai.ch" target="_blank" rel="noopener noreferrer" className="flex-shrink-0 mr-1 opacity-80 hover:opacity-100 transition-opacity">
          <img src="favicon.png" alt="Z9nAI" className="w-6 h-6" />
        </a>
        <span className={`text-xs font-bold tracking-widest mr-4 whitespace-nowrap ${isDark ? 'text-white/70' : 'text-black/70'}`}>
          Z9nAI Hours
        </span>
        {navBtn('calendar', Clock, 'Stunden')}
        {navBtn('reports', BarChart2, 'Report')}
        {navBtn('revenue', TrendingUp, 'Umsatz')}
        {navBtn('worktime', Timer, 'Arbeitszeit')}
        {navBtn('expenses', Wallet, 'Spesen')}
        {navBtn('payroll', Banknote, 'Lohn')}
        {navBtn('clients', Users, 'Kunden')}
        {navBtn('company', Building2, 'Firma')}

        <div className="ml-auto flex items-center gap-3">
          {navBtn('admin', Settings, 'Admin')}

          {/* Data directory */}
          <button
            onClick={pickDirectory}
            className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded border whitespace-nowrap transition-colors ${
              dirHandle
                ? isDark ? 'border-white/15 text-white/50 hover:border-white/30' : 'border-black/15 text-black/50 hover:border-black/30'
                : isDark ? 'border-blue-500/40 text-blue-400 hover:border-blue-400' : 'border-blue-500/40 text-blue-600 hover:border-blue-500'
            }`}
            title={dirHandle ? `Verzeichnis: geöffnet` : 'Datenverzeichnis wählen'}
          >
            <FolderOpen size={12} />
            {dirHandle ? dirHandle.name : 'Verzeichnis wählen'}
          </button>

          {/* Theme toggle */}
          <button onClick={toggleTheme}
            className={`flex items-center gap-1 p-1.5 rounded transition-colors ${isDark ? 'text-white/35 hover:text-white/70' : 'text-black/35 hover:text-black/70'}`}>
            {isDark ? <Sun size={13} /> : <Moon size={13} />}
          </button>
        </div>
      </div>

      {/* No directory warning — always visible */}
      {!dirHandle && (
        <div className={`px-4 py-2 text-[11px] flex items-center gap-2 border-b ${border} ${isDark ? 'bg-blue-950/30 text-blue-300/70 border-blue-500/20' : 'bg-blue-50 text-blue-700/70 border-blue-200'}`}>
          <FolderOpen size={12} />
          {savedHandleAvailable ? (
            <>
              Letztes Verzeichnis gefunden —
              <button onClick={reconnectDirectory} className="underline underline-offset-2 hover:opacity-80">Wieder verbinden</button>
              oder
              <button onClick={pickDirectory} className="underline underline-offset-2 hover:opacity-80">anderes wählen</button>
            </>
          ) : (
            <>
              Kein Datenverzeichnis gewählt — Daten werden nicht gespeichert.
              <button onClick={pickDirectory} className="underline underline-offset-2 hover:opacity-80">Verzeichnis wählen</button>
            </>
          )}
        </div>
      )}

      {ioError && (
        <div className={`px-4 py-2 text-[11px] border-b ${isDark ? 'bg-red-950/40 text-red-300 border-red-500/30' : 'bg-red-50 text-red-700 border-red-200'}`}>
          {ioError}
        </div>
      )}

      {/* Main content */}
      <div className="flex flex-1 overflow-hidden">
        {view === 'calendar' ? (
          <>
            <div className="flex-1 overflow-hidden">
              <Calendar onSelect={handleSelect} onEditEntry={handleEditEntry} selectedId={selectedId}
                locked={missing.length > 0} canLeave={canLeave} />
            </div>
            {panelEntry && <EntryPopover key={panelEntry.id} entry={panelEntry} onClose={handleClosePanel} missing={nudge > 0 ? missing : []} nudge={nudge} />}
          </>
        ) : view === 'clients' ? (
          <div className="flex-1 overflow-y-auto">
            <ClientsView />
          </div>
        ) : view === 'reports' ? (
          <div className="flex-1 overflow-y-auto">
            <ReportsView />
          </div>
        ) : view === 'revenue' ? (
          <div className="flex-1 overflow-y-auto">
            <RevenueView />
          </div>
        ) : view === 'worktime' ? (
          <div className="flex-1 overflow-y-auto">
            <WorktimeView />
          </div>
        ) : view === 'expenses' ? (
          <div className="flex-1 overflow-hidden">
            <ExpensesView />
          </div>
        ) : view === 'payroll' ? (
          <div className="flex-1 overflow-hidden">
            <PayrollView />
          </div>
        ) : view === 'admin' ? (
          <div className="flex-1 overflow-y-auto">
            <AdminView />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            <CompanyView />
          </div>
        )}
      </div>
    </div>
  );
}
