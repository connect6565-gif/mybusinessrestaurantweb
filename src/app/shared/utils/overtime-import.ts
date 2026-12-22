import { HrEmployeeOption } from '../interfaces/hr';
import { durationToMinutes, latinDigits } from './hhmm';

// Overtime lines imported from Excel: Employee code, (name,) Working days, Rest days, Public holidays, Note. The rows of
// the file (api/hrtransactions/overtime/import/read) matched to the employees by code; several rows of one employee
// (e.g. a row per day) are added up. A row without any time is left out (the template lists every active employee).
export interface OvertimeImportRow {
  rowNo: number;                 // the row in the file (several rows of an employee: the first)
  code: string;
  employee: HrEmployeeOption | null;
  fileName: string;              // the name written in the file (shown when the code is not found)
  working: number;               // minutes
  rest: number;
  holiday: number;
  note: string;
  rows: number;                  // rows of the file added up into it
  problem: string | null;
}

const COLUMNS: Record<'code' | 'name' | 'working' | 'rest' | 'holiday' | 'note', string[]> = {
  code: ['employee code', 'employee no', 'employee no.', 'employee number', 'emp code', 'emp no', 'code', 'no', 'no.',
    'رقم الموظف', 'كود الموظف', 'رمز الموظف', 'الرقم', 'الكود'],
  name: ['employee name', 'employee', 'name', 'اسم الموظف', 'الموظف', 'الاسم'],
  working: ['working days', 'working day', 'working', 'normal', 'overtime', 'hours', 'أيام العمل', 'يوم عمل', 'العمل الإضافي', 'الساعات'],
  rest: ['rest days', 'rest day', 'rest', 'weekly rest', 'أيام الراحة', 'يوم راحة', 'الراحة'],
  holiday: ['public holidays', 'public holiday', 'holidays', 'holiday', 'العطل الرسمية', 'عطلة رسمية', 'العطل'],
  note: ['note', 'notes', 'remark', 'remarks', 'ملاحظة', 'ملاحظات'],
};

export function matchOvertimeRows(sheet: string[][], employees: HrEmployeeOption[], maxMinutes: number,
  why: (key: string, params?: object) => string): OvertimeImportRow[] {
  const norm = (s: string | null | undefined) => latinDigits(s).trim().toLowerCase().replace(/\s+/g, ' ');
  const header = (sheet[0] ?? []).map(norm);
  const find = (names: string[]) => header.findIndex(h => names.includes(h));
  const hasHeader = find(COLUMNS.code) >= 0;
  // No header row: the template's order
  const col = hasHeader
    ? { code: find(COLUMNS.code), name: find(COLUMNS.name), working: find(COLUMNS.working), rest: find(COLUMNS.rest), holiday: find(COLUMNS.holiday), note: find(COLUMNS.note) }
    : { code: 0, name: 1, working: 2, rest: 3, holiday: 4, note: 5 };
  // By code; else as a number (Excel drops the zeros in front of 007), when only one employee fits
  const employeeOf = (code: string): HrEmployeeOption | null => {
    const exact = employees.find(e => norm(e.employeeCode) === norm(code));
    if (exact) return exact;
    const bare = (s: string) => norm(s).replace(/^0+(?=\d)/, '');
    const same = /^\d+$/.test(norm(code)) ? employees.filter(e => bare(e.employeeCode) === bare(code)) : [];
    return same.length === 1 ? same[0] : null;
  };

  const byEmployee = new Map<number, OvertimeImportRow>();
  const list: OvertimeImportRow[] = [];
  sheet.slice(hasHeader ? 1 : 0).forEach((cells, i) => {
    const cell = (c: number) => (c >= 0 ? cells[c] ?? '' : '').toString().trim();
    const code = cell(col.code);
    const times = [cell(col.working), cell(col.rest), cell(col.holiday)].map(durationToMinutes);
    if (times.every(m => m === 0)) return;   // no overtime
    const [working, rest, holiday] = times.map(m => m ?? 0);
    const employee = code ? employeeOf(code) : null;
    let problem: string | null = null;
    if (!code) problem = why('noCode');
    else if (!employee) problem = why('notFound', { code });
    else if (employee.statusId !== 1) problem = why('notActive');
    else if (times.some(m => m === null)) problem = why('badTime');

    const row: OvertimeImportRow = { rowNo: i + (hasHeader ? 2 : 1), code, employee, fileName: cell(col.name), working, rest, holiday,
      note: cell(col.note).slice(0, 300), rows: 1, problem };
    const same = employee && !problem ? byEmployee.get(employee.employeeId) : undefined;
    if (same) {
      same.working += working;
      same.rest += rest;
      same.holiday += holiday;
      same.rows++;
      if (!same.note) same.note = row.note;
      return;
    }
    if (employee && !problem) byEmployee.set(employee.employeeId, row);
    list.push(row);
  });
  for (const r of list) if (!r.problem && Math.max(r.working, r.rest, r.holiday) > maxMinutes) r.problem = why('tooLong');
  return list;
}
