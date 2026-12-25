import { IAccount } from '../interfaces/iaccount';
import { Costcenter, CostCenterStatus } from '../interfaces/costcenter';
import { latinDigits } from './hhmm';

// Journal voucher lines imported from Excel: Account code, (Account name,) Debit, Credit, Cost center, Description. The
// rows of the file (api/vouchers/import/read, blank rows kept) matched to the accounts that take entries. Each row
// becomes a line of its own. A row without any amount is left out (the template lists every account).
export interface VoucherImportRow {
  rowNo: number;                 // the row in the file
  code: string;
  nameText: string;              // the account name written in the file
  account: IAccount | null;
  debit: number;
  credit: number;
  debitText: string;             // as written in the file (shown on a row with a problem)
  creditText: string;
  costCenterId: number | null;
  costCenterText: string;
  description: string;
  problem: string | null;
}

// An amount in fils (thousandths), a whole number: sums are exact
export function toFils(amount: unknown): number {
  const n = Number(amount);
  return isFinite(n) ? Math.round(n * 1000) : 0;
}

const COLUMNS: Record<'code' | 'name' | 'debit' | 'credit' | 'costCenter' | 'description', string[]> = {
  code: ['account code', 'account no', 'account no.', 'account number', 'account', 'acc code', 'acc no', 'code',
    'رمز الحساب', 'كود الحساب', 'رقم الحساب', 'الحساب', 'الرمز', 'الكود'],
  name: ['account name', 'name', 'اسم الحساب', 'الاسم'],
  debit: ['debit', 'dr', 'dr.', 'debit amount', 'مدين', 'المدين'],
  credit: ['credit', 'cr', 'cr.', 'credit amount', 'دائن', 'الدائن'],
  costCenter: ['cost center', 'cost centre', 'مركز التكلفة', 'مركز تكلفة'],
  description: ['description', 'note', 'notes', 'narration', 'remark', 'remarks', 'details', 'البيان', 'بيان', 'الوصف', 'الشرح', 'ملاحظة', 'ملاحظات'],
};

type Why = (key: string, params?: object) => string;

// '' = 0; "1,250.500" and "1,250,000" = thousands; "12,5" = 12.5; "1,250" can be either: refused
export function amountOf(text: string, why: Why, allowNegative = false): { value: number; problem: string | null } {
  const fail = (key: string) => ({ value: 0, problem: why(key, { text }) });
  const v = latinDigits(text).replace(/٫/g, '.').replace(/٬/g, ',').replace(/[\s\u00a0\u200e\u200f]/g, '');
  if (v === '' || v === '-') return { value: 0, problem: null };
  if (/^-?[1-9]\d{0,2},\d{3}$/.test(v)) return fail('comma');
  const plain = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(v) ? v.replace(/,/g, '') : v.replace(/^(-?\d+),(\d+)$/, '$1.$2');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(plain)) return fail('badAmount');
  const n = Number(plain);
  if (Math.abs(n) >= 1e12) return fail('badAmount');
  const value = Math.round(n * 1000) / 1000;
  // A calculated cell can end in 0.30000000000000004: the same amount. A real fourth decimal is not
  if (Math.abs(n - value) > 0.000001) return fail('decimals');
  return value < 0 && !allowNegative ? fail('negative') : { value, problem: null };
}

export function matchVoucherRows(sheet: string[][], accounts: IAccount[], costCenters: Costcenter[], why: Why):
  { rows: VoucherImportRow[]; skipped: number } {
  const norm = (s: string | null | undefined) => latinDigits(s).trim().toLowerCase().replace(/\s+/g, ' ');
  const find = (header: string[], names: string[]) => header.findIndex(h => names.includes(h));
  // The header: the first row (of the first 15, a title may stand above it) with both amount columns
  const headerAt = sheet.slice(0, 15).findIndex(r => { const h = r.map(norm); return find(h, COLUMNS.debit) >= 0 && find(h, COLUMNS.credit) >= 0; });
  const header = headerAt >= 0 ? sheet[headerAt].map(norm) : [];
  // No header row: the template's order
  const col = headerAt >= 0
    ? { code: find(header, COLUMNS.code), name: find(header, COLUMNS.name), debit: find(header, COLUMNS.debit), credit: find(header, COLUMNS.credit),
        costCenter: find(header, COLUMNS.costCenter), description: find(header, COLUMNS.description) }
    : { code: 0, name: 1, debit: 2, credit: 3, costCenter: 4, description: 5 };

  const byCode = new Map(accounts.map(a => [norm(a.accountCode), a]));
  const byName = new Map<string, IAccount[]>();
  for (const a of accounts)
    for (const n of new Set([norm(a.accountNameEn), norm(a.accountNameAr)].filter(x => !!x))) byName.set(n, [...(byName.get(n) ?? []), a]);
  const active = costCenters.filter(c => c.costCenterStatusId !== CostCenterStatus.Inactive);

  const rows: VoucherImportRow[] = [];
  let skipped = 0;
  sheet.forEach((cells, i) => {
    if (i <= headerAt) return;
    const cell = (c: number) => (c >= 0 ? cells[c] ?? '' : '').toString().trim();
    const code = cell(col.code), nameText = cell(col.name), debitText = cell(col.debit), creditText = cell(col.credit);
    const costCenterText = cell(col.costCenter);
    const debit = amountOf(debitText, why), credit = amountOf(creditText, why);
    if (!debit.problem && !credit.problem && debit.value === 0 && credit.value === 0) {
      if (code || nameText) skipped++;   // an account without an amount
      return;
    }

    // By code ("1201010001", or as the page shows it: "1201010001 - Cash"); no code: by a name only one account has
    let account = code ? byCode.get(norm(code)) ?? byCode.get(norm(code.split(' - ')[0])) ?? null : null;
    let problem: string | null = null;
    if (!account) {
      const named = byName.get(norm(code || nameText)) ?? [];
      if (named.length === 1) account = named[0];
      else if (named.length > 1) problem = why('nameTwice', { code: code || nameText });
      else problem = code ? why('notFound', { code }) : why('noCode');
    }

    // By number, else by name; empty: general
    const wanted = norm(costCenterText);
    const center = wanted ? active.find(c => String(c.costCenterId) === wanted)
      ?? active.find(c => norm(c.costCenterNameEn) === wanted || norm(c.costCenterNameAr) === wanted) : undefined;

    problem ??= debit.problem ?? credit.problem ?? (debit.value > 0 && credit.value > 0 ? why('both') : null)
      ?? (wanted && !center ? why('costCenter', { text: costCenterText }) : null);
    rows.push({ rowNo: i + 1, code, nameText, account, debit: debit.value, credit: credit.value, debitText, creditText,
      costCenterId: center?.costCenterId ?? null, costCenterText, description: cell(col.description).slice(0, 500), problem });
  });
  return { rows, skipped };
}
