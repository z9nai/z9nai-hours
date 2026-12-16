export interface Address {
  street: string;
  zip: string;
  city: string;
  country: string;
}

export interface ExtraFieldConfig {
  enabled: boolean;
  label: string;
}

export interface Company {
  name: string;
  uid: string;
  iban: string;
  address: Address;
  email: string;
  phone: string;
  hoursPerDay?: number; // target working hours per working day (Arbeitszeit)
  startDate?: string;   // ISO date the company started; nothing before it is evaluated
  vacationDays?: number; // vacation entitlement per year in days; offset against the overtime at year end
  kmRate?: number;            // CHF per km for car trips (Spesen)
  expenseAllowance?: number;  // monthly lump-sum expense allowance (Pauschalspesen) in CHF
  expenseAllowanceFrom?: string; // "YYYY-MM" the allowance applies from
  payee?: Payee;              // private account expenses are paid out to (Swiss QR code)
  bexio?: BexioAccounts;      // account numbers for booking expenses in bexio
}

export interface BexioAccounts {
  expense: string;   // debit: expense account, e.g. "5832"
  credit: string;    // liability towards the payee, e.g. "2100" (payout is matched via bexio's bank integration)
}

export interface Payee {
  name: string;
  iban: string;
  street: string; // empty → company address
  zip: string;
  city: string;
}

export interface ContactPerson {
  name: string;
  email: string;
  phone: string;
}

export interface CcRecipient {
  name: string;
  email: string;
}

export interface Quota {
  hours: number; // budget in hours for the period (decimal, e.g. 733.33)
  from: string;  // ISO date, period start
  to: string;    // ISO date, period end
}

export interface Client {
  id: string;
  uid: string;
  name: string;
  address: Address;
  contact: ContactPerson;
  color: string; // key from CLIENT_COLORS palette
  hourlyRate?: number; // CHF per hour
  cc?: CcRecipient[]; // additional invoice recipients (CC)
  quota?: Quota; // hour budget (Kostendach / Kontingent)
  extraField?: ExtraFieldConfig; // optional additional entry field (configurable label)
  projectRequired?: boolean;     // entries must have a project (absent: required)
  descriptionRequired?: boolean; // entries must have a description
  revenueTarget?: number; // monthly revenue target in CHF
}

export interface TimeEntry {
  id: string;
  clientId: string;
  date: string;       // ISO date: "2024-06-16"
  startTime: string;  // "HH:MM" in 15-min steps
  endTime: string;    // "HH:MM" in 15-min steps
  description: string;
  project: string;
  extra?: string;     // value of the company-configurable extra field
}

export type View = 'calendar' | 'clients' | 'company';

export interface MonthData {
  year: number;
  month: number; // 1-12
  entries: TimeEntry[];
}

export type AbsenceType = 'ferien' | 'krank' | 'feiertag';

export interface Absence {
  type: AbsenceType;
  half?: boolean; // half day
}

export type ExpenseKind = 'auto' | 'bahn' | 'other';

export interface Expense {
  id: string;
  date: string;          // ISO date
  kind: ExpenseKind;
  clientId?: string;     // optional client the expense belongs to
  purpose: string;       // Zweck
  from?: string;         // auto: start
  to?: string;           // auto: destination
  km?: number;           // auto: distance
  rate?: number;         // auto: CHF/km at the time of entry
  route?: string;        // bahn: Strecke
  art?: string;          // other: Verpflegung Mittag, Übernachtung, …
  amount?: number;       // bahn / other: CHF (auto is km × rate)
  receipts?: string[];   // paths relative to the data directory (belege/…)
  receiptFiled?: boolean; // receipt kept elsewhere (paper, imported "Beleg abgelegt")
}

export interface ExpenseMonth {
  paidAt?: string;       // ISO date the month was paid out; locks its expenses
  allowance?: number;    // Pauschale snapshot taken when marked as paid or booked
  bexio?: BexioBooking;  // booked in bexio; locks its expenses
}

export interface BexioBooking {
  bookedAt: string;      // ISO date
  amount: number;
  entryId?: number;      // bexio manual entry id (absent: booked manually in bexio)
  refNr?: string;
  filesPath?: string;     // API path to attach files to this booking
  missingFiles?: string[]; // attachments that could not be uploaded (absent: unknown)
}

export interface ExpenseData {
  expenses: Expense[];
  months: Record<string, ExpenseMonth>; // "YYYY-MM" → status
}

// ── Payroll (Lohn) ───────────────────────────────────────────────────────────
export interface PayrollRates {
  // employee deductions in % of the AHV salary
  ahv: number;          // AHV/IV/EO
  alv: number;
  nbu: number;          // Nichtberufsunfall
  ktg: number;          // Krankentaggeld (employee share)
  // BVG (pension fund) per policy: insured salary = annual salary − coordination deduction
  bvgSalary: number;    // annual salary for BVG
  bvgCoordination: number;
  bvgEmployee: number;  // % of the insured salary
  bvgEmployer: number;  // % of the insured salary
  bvgRiskEmployer: number; // CHF per year: risk premium incl. admin costs per policy, paid by the employer alone
  // employer contributions in % of the AHV salary
  agAhv: number;
  agAlv: number;
  fak: number;          // Familienausgleichskasse
  vk: number;           // Verwaltungskosten in % of the AHV contributions (AN + AG)
  bu: number;           // Berufsunfall
  agKtg: number;
  alvCeiling: number;   // annual maximum salary for ALV / UVG (e.g. 148200)
  childAllowance: number; // CHF per child and month
}

export interface PayrollMonth {
  gross: number;
  bonus?: number;
  children?: number;
  withholdingTax?: number; // Quellensteuer (deduction)
  advance?: number;        // à-conto already paid out (reduces the payout)
  paidAt?: string;         // ISO date the payout was made; locks the month
  bexio?: PayrollBooking;  // booked in bexio; booking again only after it was removed there
}

export interface PayrollBooking {
  bookedAt: string;        // ISO date
  entryId: number;         // bexio manual entry id (one group entry per month)
  refNr?: string;
  base: number;            // gross salary booked
  payout: number;          // bank total booked
}

// bexio account numbers for the salary booking; an empty one means "not booked"
export interface PayrollAccounts {
  salary: string;      // Lohnaufwand
  agAhv: string;       // employer AHV/IV/EO/ALV + admin costs
  agFak: string;
  agBvg: string;       // employer BVG (savings share + risk)
  agAccident: string;  // employer accident insurance
  agKtg: string;
  kkAhv: string;       // current account AHV/IV/EO/ALV
  kkBvg: string;       // current account pension fund
  kkFak: string;       // current account FAK (incl. child allowances)
  kkAccident: string;  // current account accident insurance
  kkKtg: string;       // current account Krankentaggeld
  bank: string;        // payout: bank account, or a transit account matched by the bank reconciliation
}

export interface PayrollData {
  employee: { name: string; ahvNr: string };
  rates: Record<string, PayrollRates>;   // "YYYY" → rates of that year
  months: Record<string, PayrollMonth>;  // "YYYY-MM" → month
  accounts?: Partial<PayrollAccounts>;   // bexio accounts for the salary booking
}
