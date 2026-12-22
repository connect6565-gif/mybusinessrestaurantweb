// Human Resources > Overtime, Salary adjustments, Loans & advances, Salary changes (api/hrtransactions).
// statusId: 1 draft, 2 approved, 3 cancelled. An approved row is paid by the next payroll calculated.

// The kinds listed by the HrTransactions page (overtime is a document with lines: HrOvertime below)
export type HrTxKind = 'adjustments' | 'loans' | 'salarychanges';

export interface HrTxSearch {
  dateFrom: string | null;
  dateTo: string | null;
  employeeId: number | null;
  statusId: number | null;      // 4: paid / paid off / in effect, 5: approved, not yet
}

export interface HrTx {
  id: number;
  code: string;
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  txDate: string;               // adjustment date / loan date / effective date
  notes: string | null;
  statusId: number;
  createdAt: string;
  approvedAt: string | null;
  // adjustment, loan
  amount?: number;
  payrollRunId?: number | null;
  payrollCode?: string | null;
  // adjustment
  payItemId?: number;
  itemName?: string | null;
  kind?: 'A' | 'D';
  // loan
  installment?: number;
  startDate?: string;
  paidFromAccountId?: number | null;
  paidFromAccountName?: string | null;
  voucherId?: number | null;
  voucherCode?: string | null;
  recovered?: number;
  balance?: number;
  installments?: HrLoanInstallment[];
  // salary change
  oldSalary?: number;
  newSalary?: number;
  appliedAt?: string | null;
}

export interface HrLoanInstallment {
  payrollRunId: number;
  payrollCode: string;
  periodFrom: string;
  periodTo: string;
  amount: number;
}

// What the form sends (the fields of its kind)
export interface HrTxSave {
  employeeId: number;
  txDate: string | null;
  notes: string | null;
  payItemId?: number;
  amount?: number;
  installment?: number;
  startDate?: string | null;
  paidFromAccountId?: number | null;
  newSalary?: number;
}

export type HrTxAction = 'approve' | 'unapprove' | 'cancel';

export interface HrTxSettings {
  overtimeSource: 'TRANSACTIONS' | 'ATTENDANCE' | 'BOTH';
  rateWorking: number;          // HR settings > overtime rate (read only here)
  rateRest: number;
  rateHoliday: number;
  loanPayItemId: number | null;
}

// Overtime: a document (date, notes, status) with a line per employee: the period's overtime minutes on working days,
// rest days and public holidays (typed and shown as hh:mm). Approved as a whole; the payroll whose period ends on or
// after its date pays the lines (payrollRunId of a line).
export interface HrOvertime {
  id: number;
  code: string;
  overtimeDate: string;
  notes: string | null;
  statusId: number;
  lineCount: number;            // employees
  minutesWorking: number;
  minutesRest: number;
  minutesHoliday: number;
  amount: number;               // an estimate at the employees' salary today
  paidLines: number;
  createdAt: string;
  approvedAt: string | null;
  lines: HrOvertimeLine[];      // one document only
}

export interface HrOvertimeLine {
  lineId: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  minutesWorking: number;
  minutesRest: number;
  minutesHoliday: number;
  rateWorking: number;          // the rates when it was saved
  rateRest: number;
  rateHoliday: number;
  amount: number;
  notes: string | null;
  payrollRunId: number | null;
  payrollCode: string | null;
}

export interface HrOvertimeSave {
  overtimeDate: string | null;
  notes: string | null;
  lines: { employeeId: number | null; minutesWorking: number; minutesRest: number; minutesHoliday: number; notes: string | null }[];
}

// An employee's hourly wage today
export interface HrOvertimeHourly {
  employeeId: number;
  hourly: number;
}
