import { latinDigits } from './hhmm';
import { amountOf, toFils } from './voucher-import';

// Budgets: amounts are kept in fils (thousandths, whole numbers), so sums are exact.

export interface BudgetAccount {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  block: 'R' | 'C' | 'E';        // its place in the profit and loss: revenue, cost of sales, expenses
}

// The calendar months of a year, 'yyyy-MM'
export function monthsOf(dateFrom: string, dateTo: string): string[] {
  const months: string[] = [];
  let [y, m] = dateFrom.slice(0, 7).split('-').map(Number);
  for (const last = dateTo.slice(0, 7); months.length < 60; m === 12 ? (y++, m = 1) : m++) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month > last) break;
    months.push(month);
  }
  return months;
}

// A year's amount over its months, the same in each; what does not divide goes to the last
export function spreadEvenly(total: number, months: number): number[] {
  const each = Math.trunc(total / months);
  return Array.from({ length: months }, (_, i) => i < months - 1 ? each : total - each * (months - 1));
}

type Why = (key: string, params?: object) => string;

// A typed amount in fils ('' = 0), or why it cannot be read
export function readAmount(text: string, why: Why): { fils: number; problem: string | null } {
  const a = amountOf(text, why, true);
  return { fils: toFils(a.value), problem: a.problem };
}

export interface BudgetImport {
  amounts: Map<number, number[]>;                                    // account id -> fils per month
  problems: { rowNo: number; code: string; problem: string }[];
  headerProblem: string | null;                                      // the whole file cannot be used
}

const CODE = ['account code', 'account no', 'account number', 'account', 'code', 'رمز الحساب', 'كود الحساب', 'رقم الحساب', 'الحساب', 'الرمز'];
const TOTAL = ['year total', 'total', 'yearly total', 'إجمالي السنة', 'اجمالي السنة', 'الإجمالي', 'الاجمالي'];

// The rows of a file (api/budgets/import/read) matched to the accounts and the months of the year. A row has amounts in
// the months, or only a year total (spread evenly); a row without amounts is left out.
export function matchBudgetRows(sheet: string[][], accounts: BudgetAccount[], months: string[], why: Why): BudgetImport {
  const norm = (s: string | null | undefined) => latinDigits(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  const result: BudgetImport = { amounts: new Map(), problems: [], headerProblem: null };
  const headerAt = sheet.slice(0, 15).findIndex(r => {
    const h = r.map(norm);
    return h.some(x => CODE.includes(x)) && h.some(x => /^\d{4}-\d{2}$/.test(x) || TOTAL.includes(x));
  });
  if (headerAt < 0) return { ...result, headerProblem: why('noHeader', { month: months[0] }) };
  const header = sheet[headerAt].map(norm);
  const codeAt = header.findIndex(h => CODE.includes(h)), totalAt = header.findIndex(h => TOTAL.includes(h));
  const other = header.find(h => /^\d{4}-\d{2}$/.test(h) && !months.includes(h));
  if (other) return { ...result, headerProblem: why('otherYear', { month: other }) };
  const monthAt = months.map(m => header.indexOf(m));

  const byCode = new Map(accounts.map(a => [norm(a.accountCode), a]));
  sheet.forEach((cells, i) => {
    if (i <= headerAt) return;
    const cell = (c: number) => (c >= 0 ? cells[c] ?? '' : '').toString().trim();
    const code = cell(codeAt);
    const read = monthAt.map(c => readAmount(cell(c), why));
    const total = readAmount(cell(totalAt), why);
    const fail = (problem: string) => { result.problems.push({ rowNo: i + 1, code, problem }); };
    const wrong = read.find(a => a.problem)?.problem ?? total.problem;
    const sum = read.reduce((s, a) => s + a.fils, 0), any = read.some(a => a.fils !== 0);
    if (!wrong && !any && total.fils === 0) return;
    const account = byCode.get(norm(code)) ?? byCode.get(norm(code.split(' - ')[0]));
    if (!code) return fail(why('noCode'));
    if (!account) return fail(why('notFound', { code }));
    if (wrong) return fail(wrong);
    if (any && total.fils !== 0 && total.fils !== sum) return fail(why('totalDiffers'));
    if (result.amounts.has(account.accountId)) return fail(why('twice', { code }));
    result.amounts.set(account.accountId, any ? read.map(a => a.fils) : spreadEvenly(total.fils, months.length));
  });
  return result;
}
