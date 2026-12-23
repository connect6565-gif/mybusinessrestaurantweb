// Human Resources (api/hrsetup, hremployees, hrleaves, hrattendance, hrpayroll). Dates are 'yyyy-MM-dd...' from the
// API; name = the request's language.

// ---- Setup ----
export interface HrLookup {
  id: number;
  code: string | null;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  isActive: boolean;
  used?: number;
  parentId?: number | null;   // departments: the one above it
}

export type HrLookupKind = 'departments' | 'jobs' | 'educationlevels' | 'documenttypes' | 'banks';

// accrual: ACCRUE (earned day by day, carried over), YEARLY (days a year), NONE (no balance)
export interface HrLeaveType extends HrLookup {
  accrual: 'ACCRUE' | 'YEARLY' | 'NONE';
  daysPerYear: number;
  payPercent: number;
  isSick: boolean;
  isAnnual: boolean;
  gender?: 'M' | 'F' | null;   // for men or women only (null: everyone), e.g. maternity leave: F
}

export interface HrPayItem extends HrLookup {
  kind: 'A' | 'D';            // allowance / deduction
  accountId: number | null;
  accountCode?: string | null;
  accountName?: string | null;
  inIndemnity: boolean;
}

export interface HrSalaryCycle extends HrLookup {
  frequency: 'MONTHLY' | 'BIWEEKLY' | 'WEEKLY';
  payDay: number | null;
  lastPeriodTo?: string | null;
}

export interface HrSettings {
  daysPerMonth: number;
  hoursPerDay: number;
  overtimeRate: number;
  salaryExpenseAccountId: number | null;
  allowanceAccountId: number | null;
  deductionAccountId: number | null;
  salaryPayableAccountId: number | null;
  eosExpenseAccountId: number | null;
  eosPayableAccountId: number | null;
  loanPaidFromAccountId: number | null;   // employee loans without an account of their own
  excludeUnpaidLeave: boolean;   // days not counted in the service (indemnity and leave earned)
  excludeAbsence: boolean;
}

export interface HrAccountOption {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  accountName?: string | null;
}

export interface HrEmployeeOption {
  employeeId: number;
  employeeCode: string;
  nameEn: string | null;
  nameAr: string | null;
  name: string | null;
  gender?: 'M' | 'F' | null;
  statusId: number;
  hireDate: string;
  terminationDate: string | null;
  departmentId: number | null;
  departmentName: string | null;
  locationId: number | null;
  salaryCycleId: number | null;
}

export interface HrUserOption {
  userId: string;
  userName: string | null;
  userFullName: string | null;
  email: string | null;
  employeeId: number | null;
}

// ---- Employees (statusId: 1 Active, 2 Suspended, 3 Terminated) ----
export interface HrEmployeeListItem {
  employeeId: number;
  employeeCode: string;
  nameEn: string | null;
  nameAr: string | null;
  name: string | null;
  phone: string | null;
  civilId: string | null;
  hireDate: string;
  statusId: number;
  terminationDate: string | null;
  basicSalary: number;
  grossSalary: number;
  departmentId: number | null;
  departmentName: string | null;
  jobId: number | null;
  jobName: string | null;
  locationId: number | null;
  locationName: string | null;
  nationalityId: number | null;
  nationalityName: string | null;
  expiringDocuments: number;
}

export interface HrEducation {
  educationLevelId: number | null;
  levelName?: string | null;
  institution: string | null;
  major: string | null;
  graduationYear: number | null;
  grade: string | null;
}

export interface HrDocument {
  documentTypeId: number | null;
  typeName?: string | null;
  documentNumber: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  notes: string | null;
}

export interface HrPayItemAmount {
  payItemId: number;
  name?: string | null;
  kind?: string | null;
  amount: number;
}

export interface HrLeaveDays {
  leaveTypeId: number;
  days: number;
  asOfDate: string | null;   // days = what was left at the end of this date; null: added to what is earned from the hire date
}

export interface HrEmployee {
  employeeId: number;
  employeeCode: string | null;
  nameEn: string | null;
  nameAr: string | null;
  gender: 'M' | 'F' | null;
  birthDate: string | null;
  nationalityId: number | null;
  maritalStatus: 'S' | 'M' | 'D' | 'W' | null;
  civilId: string | null;
  passportNo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  hireDate: string;
  departmentId: number | null;
  jobId: number | null;
  locationId: number | null;
  managerId: number | null;
  managerName?: string | null;
  userId: string | null;
  salaryCycleId: number | null;
  basicSalary: number;
  paymentMethod: 'BANK' | 'CASH';
  bankId?: number | null;     // HR setup > Banks
  bankName: string | null;
  iban: string | null;
  statusId: number;
  terminationDate: string | null;
  terminationReason: string | null;
  notes: string | null;
  unpaidDaysBefore: number;           // before the system: calendar days of unpaid leave, not counted in the service
  indemnityPaid: number;              // and indemnity already paid, deducted at the end of service
  indemnityPaidDate: string | null;
  endOfServiceId?: number | null;
  createdByName?: string | null;
  createdAt?: string | null;
  updatedByName?: string | null;
  updatedAt?: string | null;
  education: HrEducation[];
  documents: HrDocument[];
  payItems: HrPayItemAmount[];
  openingBalances: HrLeaveDays[];
}

export interface HrDocumentExpiring {
  documentId: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  typeName: string | null;
  documentNumber: string | null;
  expiryDate: string;
  daysLeft: number;
}

// ---- Leaves (statusId: 1 Pending, 2 Approved, 3 Rejected, 4 Cancelled) ----
export interface HrLeave {
  leaveRequestId: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  leaveTypeId: number;
  typeName: string | null;
  payPercent: number;
  isSick: boolean;
  fromDate: string;
  toDate: string;
  days: number;
  unpaidDays: number;           // not taken from the balance, deducted in the payroll (the last days of the leave)
  balance: number | null;       // a pending request: the balance left before it (null: none kept)
  earnPerDay: number;           // the leave days one unpaid calendar day does not earn (0: it earns)
  reason: string | null;
  statusId: number;
  decisionNote: string | null;
  decidedByName: string | null;
  decidedAt: string | null;
  createdByName: string | null;
  createdAt: string;
}

export interface HrLeaveSearch {
  dateFrom?: string | null;
  dateTo?: string | null;
  employeeId?: number | null;
  leaveTypeId?: number | null;
  statusId?: number | null;
  sickOnly?: boolean;
}

// What the employee receives for a leave: the paid days at the daily wage + the days worked in the month not paid yet
export interface HrLeavePay {
  monthlyWage: number;
  dailyWage: number;
  payPercent: number;
  paidDays: number;
  leaveAmount: number;
  paidTo: string | null;        // the last approved payroll of the employee
  workFrom: string | null;
  workTo: string | null;
  workedDays: number;
  monthDays: number;
  workedAmount: number;
  totalAmount: number;
}

export interface HrLeaveSave {
  employeeId: number;
  leaveTypeId: number;
  fromDate: string;
  toDate: string;
  days: number | null;
  unpaidDays: number | null;
  reason: string | null;
}

export interface HrLeaveBalance {
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  hireDate: string;
  statusId: number;
  leaveTypeId: number;
  typeName: string | null;
  accrual: string | null;
  entitled: number;
  taken: number;
  pending: number;
  balance: number;
  earnPerDay: number;           // the leave days one unpaid calendar day does not earn (0: it earns)
}

// ---- Attendance (statusId: 1 Present, 2 Absent, 3 Late, 4 Day off; null = nothing entered) ----
export interface HrAttendanceRow {
  employeeId: number;
  employeeCode?: string | null;
  employeeName?: string | null;
  departmentName?: string | null;
  statusId: number | null;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  overtimeHours: number;
  notes: string | null;
  leaveName?: string | null;
  isLocked?: boolean;
  // Time attendance (read only)
  earlyLeaveMinutes?: number;
  workedMinutes?: number | null;
  missingPunch?: boolean;
  isManual?: boolean;               // typed or changed on the sheet: processing keeps it
  shiftName?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  isDayOff?: boolean;
  holidayName?: string | null;
  punches?: number;
}

export interface HrAttendanceSummary {
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  daysOff: number;
  lateMinutes: number;
  overtimeHours: number;
}

// ---- Payroll (statusId: 1 Draft, 2 Approved, 3 Cancelled) ----
export interface HrPayrollListItem {
  payrollRunId: number;
  payrollCode: string;
  salaryCycleId: number;
  cycleName: string | null;
  frequency: string | null;
  periodFrom: string;
  periodTo: string;
  payDate: string;
  statusId: number;
  totalGross: number;
  totalDeductions: number;
  totalNet: number;
  employees?: number;
  voucherId: number | null;
  voucherCode: string | null;
  createdByName: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
}

export interface HrPayrollLineItem {
  payItemId: number;
  code: string | null;
  name: string | null;
  kind: 'A' | 'D';
  amount: number;
}

export interface HrPayrollLine {
  employeeId: number;
  employeeCode: string;
  employeeName: string | null;
  departmentName: string | null;
  jobName: string | null;
  paymentMethod: string | null;
  bankName: string | null;
  iban: string | null;
  daysWorked: number;
  periodDays: number;
  monthlySalary: number;
  basicSalary: number;
  allowances: number;
  overtimeHours: number;
  overtimeAmount: number;
  absenceDays: number;
  absenceAmount: number;
  unpaidLeaveDays: number;
  unpaidLeaveAmount: number;
  deductions: number;
  otherAdditions: number;
  otherDeductions: number;
  netSalary: number;
  notes: string | null;
  items: HrPayrollLineItem[];
}

export interface HrPayroll extends HrPayrollListItem {
  notes: string | null;
  createdAt: string | null;
  updatedByName: string | null;
  updatedAt: string | null;
  lines: HrPayrollLine[];
}

export interface HrPayrollCreate {
  salaryCycleId: number;
  periodFrom: string;
  periodTo: string;
  payDate: string;
  notes: string | null;
}

export interface HrPayrollAdjust {
  payDate: string;
  notes: string | null;
  lines: { employeeId: number; otherAdditions: number; otherDeductions: number; notes: string | null }[];
}

// ---- End of service (reason: RESIGN / END; statusId: 1 Draft, 2 Approved, 3 Cancelled) ----
export interface HrEosCalc {
  employeeId: number;
  endDate: string;
  reason: 'RESIGN' | 'END';
  hireDate: string;
  serviceDays: number;     // every day from the hire date
  unpaidDays: number;      // of them not counted: unpaid leave
  absenceDays: number;     // and absences (HR settings)
  serviceYears: number;    // of the days counted
  monthlyWage: number;
  dailyWage: number;
  fullIndemnity: number;
  entitlementPercent: number;
  indemnity: number;
  paidBefore: number;      // indemnity already paid, deducted
  leaveDays: number;
  leaveAmount: number;
}

export interface HrEos extends HrEosCalc {
  endOfServiceId: number;
  code: string;
  employeeCode: string;
  employeeName: string | null;
  otherAdditions: number;
  otherDeductions: number;
  totalAmount: number;
  notes: string | null;
  statusId: number;
  voucherId: number | null;
  voucherCode: string | null;
  createdByName: string | null;
  createdAt: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
}

export interface HrEosSave {
  employeeId: number;
  endDate: string;
  reason: 'RESIGN' | 'END';
  otherAdditions: number;
  otherDeductions: number;
  notes: string | null;
}
