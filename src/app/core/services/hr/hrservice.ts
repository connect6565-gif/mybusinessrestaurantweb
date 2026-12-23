import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  HrAccountOption, HrAttendanceRow, HrAttendanceSummary, HrDocumentExpiring, HrEmployee, HrEmployeeListItem, HrEmployeeOption,
  HrEos, HrEosCalc, HrEosSave, HrLeave, HrLeaveBalance, HrLeaveSave, HrLeaveSearch, HrLeaveType, HrLookup, HrLookupKind,
  HrPayItem, HrPayroll, HrPayrollAdjust, HrPayrollCreate, HrPayrollListItem, HrSalaryCycle, HrSettings, HrUserOption, HrLeavePay } from '../../../shared/interfaces/hr';

// Human Resources. Rule errors are 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class Hrservice {
  private readonly http = inject(HttpClient);
  private readonly base = environment.baseUrl;

  // ---- Setup (changes return the whole list) ----
  lookups(kind: HrLookupKind): Observable<HrLookup[]> {
    return this.http.get<HrLookup[]>(`${this.base}/api/hrsetup/lookups/${kind}`);
  }
  saveLookup(kind: HrLookupKind, row: HrLookup): Observable<HrLookup[]> {
    return row.id
      ? this.http.put<HrLookup[]>(`${this.base}/api/hrsetup/lookups/${kind}/${row.id}`, row)
      : this.http.post<HrLookup[]>(`${this.base}/api/hrsetup/lookups/${kind}`, row);
  }
  deleteLookup(kind: HrLookupKind, id: number): Observable<HrLookup[]> {
    return this.http.delete<HrLookup[]>(`${this.base}/api/hrsetup/lookups/${kind}/${id}`);
  }

  leaveTypes(): Observable<HrLeaveType[]> {
    return this.http.get<HrLeaveType[]>(`${this.base}/api/hrsetup/leavetypes`);
  }
  saveLeaveType(row: HrLeaveType): Observable<HrLeaveType[]> {
    return row.id
      ? this.http.put<HrLeaveType[]>(`${this.base}/api/hrsetup/leavetypes/${row.id}`, row)
      : this.http.post<HrLeaveType[]>(`${this.base}/api/hrsetup/leavetypes`, row);
  }
  deleteLeaveType(id: number): Observable<HrLeaveType[]> {
    return this.http.delete<HrLeaveType[]>(`${this.base}/api/hrsetup/leavetypes/${id}`);
  }

  payItems(): Observable<HrPayItem[]> {
    return this.http.get<HrPayItem[]>(`${this.base}/api/hrsetup/payitems`);
  }
  savePayItem(row: HrPayItem): Observable<HrPayItem[]> {
    return row.id
      ? this.http.put<HrPayItem[]>(`${this.base}/api/hrsetup/payitems/${row.id}`, row)
      : this.http.post<HrPayItem[]>(`${this.base}/api/hrsetup/payitems`, row);
  }
  deletePayItem(id: number): Observable<HrPayItem[]> {
    return this.http.delete<HrPayItem[]>(`${this.base}/api/hrsetup/payitems/${id}`);
  }

  // Reasons of the one-off salary adjustments (bonus, penalty ...), apart from the monthly allowances and deductions
  adjustmentReasons(): Observable<HrPayItem[]> {
    return this.http.get<HrPayItem[]>(`${this.base}/api/hrsetup/adjustmentreasons`);
  }
  saveAdjustmentReason(row: HrPayItem): Observable<HrPayItem[]> {
    return row.id
      ? this.http.put<HrPayItem[]>(`${this.base}/api/hrsetup/adjustmentreasons/${row.id}`, row)
      : this.http.post<HrPayItem[]>(`${this.base}/api/hrsetup/adjustmentreasons`, row);
  }
  deleteAdjustmentReason(id: number): Observable<HrPayItem[]> {
    return this.http.delete<HrPayItem[]>(`${this.base}/api/hrsetup/adjustmentreasons/${id}`);
  }

  salaryCycles(): Observable<HrSalaryCycle[]> {
    return this.http.get<HrSalaryCycle[]>(`${this.base}/api/hrsetup/salarycycles`);
  }
  saveSalaryCycle(row: HrSalaryCycle): Observable<HrSalaryCycle[]> {
    return row.id
      ? this.http.put<HrSalaryCycle[]>(`${this.base}/api/hrsetup/salarycycles/${row.id}`, row)
      : this.http.post<HrSalaryCycle[]>(`${this.base}/api/hrsetup/salarycycles`, row);
  }
  deleteSalaryCycle(id: number): Observable<HrSalaryCycle[]> {
    return this.http.delete<HrSalaryCycle[]>(`${this.base}/api/hrsetup/salarycycles/${id}`);
  }

  employeeOptions(): Observable<HrEmployeeOption[]> {
    return this.http.get<HrEmployeeOption[]>(`${this.base}/api/hrsetup/employee-options`);
  }

  // ---- Employees ----
  employees(): Observable<HrEmployeeListItem[]> {
    return this.http.get<HrEmployeeListItem[]>(`${this.base}/api/hremployees`);
  }
  employee(id: number): Observable<HrEmployee> {
    return this.http.get<HrEmployee>(`${this.base}/api/hremployees/${id}`);
  }
  saveEmployee(e: HrEmployee): Observable<HrEmployee> {
    return e.employeeId
      ? this.http.put<HrEmployee>(`${this.base}/api/hremployees/${e.employeeId}`, e)
      : this.http.post<HrEmployee>(`${this.base}/api/hremployees`, e);
  }
  deleteEmployee(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/api/hremployees/${id}`);
  }
  documentsExpiring(days = 30): Observable<HrDocumentExpiring[]> {
    return this.http.get<HrDocumentExpiring[]>(`${this.base}/api/hremployees/documents-expiring`, { params: { days } });
  }
  userOptions(): Observable<HrUserOption[]> {
    return this.http.get<HrUserOption[]>(`${this.base}/api/hremployees/user-options`);
  }

  // ---- Leaves ----
  leaves(search: HrLeaveSearch): Observable<HrLeave[]> {
    return this.http.post<HrLeave[]>(`${this.base}/api/hrleaves/search`, search);
  }
  leave(id: number): Observable<HrLeave> {
    return this.http.get<HrLeave>(`${this.base}/api/hrleaves/${id}`);
  }
  saveLeave(id: number, dto: HrLeaveSave): Observable<HrLeave> {
    return id
      ? this.http.put<HrLeave>(`${this.base}/api/hrleaves/${id}`, dto)
      : this.http.post<HrLeave>(`${this.base}/api/hrleaves`, dto);
  }
  // unpaidDays: approving, the days unpaid (null: as on the request)
  decideLeave(id: number, approve: boolean, note: string | null, unpaidDays: number | null = null): Observable<HrLeave> {
    return this.http.post<HrLeave>(`${this.base}/api/hrleaves/${id}/decide`, { approve, note, unpaidDays });
  }
  cancelLeave(id: number): Observable<HrLeave> {
    return this.http.post<HrLeave>(`${this.base}/api/hrleaves/${id}/cancel`, {});
  }
  // An approved leave back to pending (to edit it)
  unapproveLeave(id: number): Observable<HrLeave> {
    return this.http.post<HrLeave>(`${this.base}/api/hrleaves/${id}/unapprove`, {});
  }
  leavePay(employeeId: number, leaveTypeId: number, fromDate: string, paidDays: number): Observable<HrLeavePay> {
    return this.http.get<HrLeavePay>(`${this.base}/api/hrleaves/pay`, { params: { employeeId, leaveTypeId, fromDate, paidDays } });
  }
  leaveBalances(asOf: string | null, employeeId?: number | null): Observable<HrLeaveBalance[]> {
    const params: Record<string, string> = {};
    if (asOf) params['asOf'] = asOf;
    if (employeeId) params['employeeId'] = String(employeeId);
    return this.http.get<HrLeaveBalance[]>(`${this.base}/api/hrleaves/balances`, { params });
  }

  // ---- Attendance ----
  attendanceSheet(date: string, departmentId: number | null, locationId: number | null): Observable<HrAttendanceRow[]> {
    const params: Record<string, string> = { date };
    if (departmentId) params['departmentId'] = String(departmentId);
    if (locationId) params['locationId'] = String(locationId);
    return this.http.get<HrAttendanceRow[]>(`${this.base}/api/hrattendance/sheet`, { params });
  }
  saveAttendance(workDate: string, rows: HrAttendanceRow[]): Observable<unknown> {
    return this.http.post(`${this.base}/api/hrattendance`, { workDate, rows });
  }
  attendanceSummary(from: string, to: string, departmentId: number | null): Observable<HrAttendanceSummary[]> {
    const params: Record<string, string> = { from, to };
    if (departmentId) params['departmentId'] = String(departmentId);
    return this.http.get<HrAttendanceSummary[]>(`${this.base}/api/hrattendance/summary`, { params });
  }

  // ---- Payroll ----
  payrolls(year: number | null, salaryCycleId: number | null, statusId: number | null): Observable<HrPayrollListItem[]> {
    const params: Record<string, string> = {};
    if (year) params['year'] = String(year);
    if (salaryCycleId) params['salaryCycleId'] = String(salaryCycleId);
    if (statusId) params['statusId'] = String(statusId);
    return this.http.get<HrPayrollListItem[]>(`${this.base}/api/hrpayroll`, { params });
  }
  payroll(id: number): Observable<HrPayroll> {
    return this.http.get<HrPayroll>(`${this.base}/api/hrpayroll/${id}`);
  }
  createPayroll(dto: HrPayrollCreate): Observable<HrPayroll> {
    return this.http.post<HrPayroll>(`${this.base}/api/hrpayroll`, dto);
  }
  calculatePayroll(id: number): Observable<HrPayroll> {
    return this.http.post<HrPayroll>(`${this.base}/api/hrpayroll/${id}/calculate`, {});
  }
  adjustPayroll(id: number, dto: HrPayrollAdjust): Observable<HrPayroll> {
    return this.http.put<HrPayroll>(`${this.base}/api/hrpayroll/${id}`, dto);
  }
  approvePayroll(id: number): Observable<HrPayroll> {
    return this.http.post<HrPayroll>(`${this.base}/api/hrpayroll/${id}/approve`, {});
  }
  // Back to draft: refused when something was posted after it
  unapprovePayroll(id: number): Observable<HrPayroll> {
    return this.http.post<HrPayroll>(`${this.base}/api/hrpayroll/${id}/unapprove`, {});
  }

  cancelPayroll(id: number): Observable<HrPayroll> {
    return this.http.post<HrPayroll>(`${this.base}/api/hrpayroll/${id}/cancel`, {});
  }

  // ---- End of service ----
  eosList(statusId: number | null): Observable<HrEos[]> {
    const params: Record<string, string> = {};
    if (statusId) params['statusId'] = String(statusId);
    return this.http.get<HrEos[]>(`${this.base}/api/hrpayroll/eos`, { params });
  }
  eos(id: number): Observable<HrEos> {
    return this.http.get<HrEos>(`${this.base}/api/hrpayroll/eos/${id}`);
  }
  eosCalc(dto: HrEosSave): Observable<HrEosCalc> {
    return this.http.post<HrEosCalc>(`${this.base}/api/hrpayroll/eos/calc`, dto);
  }
  saveEos(id: number, dto: HrEosSave): Observable<HrEos> {
    return id
      ? this.http.put<HrEos>(`${this.base}/api/hrpayroll/eos/${id}`, dto)
      : this.http.post<HrEos>(`${this.base}/api/hrpayroll/eos`, dto);
  }
  approveEos(id: number): Observable<HrEos> {
    return this.http.post<HrEos>(`${this.base}/api/hrpayroll/eos/${id}/approve`, {});
  }
  cancelEos(id: number): Observable<HrEos> {
    return this.http.post<HrEos>(`${this.base}/api/hrpayroll/eos/${id}/cancel`, {});
  }

  // ---- Settings ----
  settings(): Observable<HrSettings> {
    return this.http.get<HrSettings>(`${this.base}/api/hrpayroll/settings`);
  }
  saveSettings(dto: HrSettings): Observable<HrSettings> {
    return this.http.put<HrSettings>(`${this.base}/api/hrpayroll/settings`, dto);
  }
  accountOptions(): Observable<HrAccountOption[]> {
    return this.http.get<HrAccountOption[]>(`${this.base}/api/hrpayroll/account-options`);
  }
}
