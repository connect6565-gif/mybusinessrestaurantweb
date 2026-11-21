import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  TaClock, TaPosition, TaHoliday, TaImportCheck, TaProcess, TaProcessResult, TaPunch, TaPunchAdd, TaPunchSearch, TaScheduleHistory,
  TaScheduleRow, TaShift
} from '../../../shared/interfaces/attendance';

// Time attendance (the daily sheet itself is in Hrservice: api/hrattendance). Rule errors are 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class AttendanceService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.baseUrl;

  // ---- Shifts (changes return the whole list) ----
  shifts(): Observable<TaShift[]> {
    return this.http.get<TaShift[]>(`${this.base}/api/tasetup/shifts`);
  }
  saveShift(row: TaShift): Observable<TaShift[]> {
    return row.shiftId
      ? this.http.put<TaShift[]>(`${this.base}/api/tasetup/shifts/${row.shiftId}`, row)
      : this.http.post<TaShift[]>(`${this.base}/api/tasetup/shifts`, row);
  }
  deleteShift(id: number): Observable<TaShift[]> {
    return this.http.delete<TaShift[]>(`${this.base}/api/tasetup/shifts/${id}`);
  }
  setDefaultShift(defaultShiftId: number | null): Observable<TaShift[]> {
    return this.http.put<TaShift[]>(`${this.base}/api/tasetup/settings`, { defaultShiftId });
  }

  // ---- Schedules ----
  schedules(date: string, departmentId: number | null): Observable<TaScheduleRow[]> {
    let params = new HttpParams().set('date', date);
    if (departmentId) params = params.set('departmentId', departmentId);
    return this.http.get<TaScheduleRow[]>(`${this.base}/api/tasetup/schedules`, { params });
  }
  assign(shiftId: number | null, fromDate: string, employeeIds: number[]): Observable<TaScheduleRow[]> {
    return this.http.post<TaScheduleRow[]>(`${this.base}/api/tasetup/schedules`, { shiftId, fromDate, employeeIds });
  }
  scheduleHistory(employeeId: number): Observable<TaScheduleHistory[]> {
    return this.http.get<TaScheduleHistory[]>(`${this.base}/api/tasetup/schedules/${employeeId}/history`);
  }
  saveDeviceUser(employeeId: number, deviceUserId: string | null): Observable<unknown> {
    return this.http.put(`${this.base}/api/tasetup/device-user/${employeeId}`, { deviceUserId });
  }

  // ---- Holidays ----
  holidays(year: number | null): Observable<TaHoliday[]> {
    let params = new HttpParams();
    if (year) params = params.set('year', year);
    return this.http.get<TaHoliday[]>(`${this.base}/api/tasetup/holidays`, { params });
  }
  saveHoliday(row: TaHoliday): Observable<TaHoliday[]> {
    return row.holidayId
      ? this.http.put<TaHoliday[]>(`${this.base}/api/tasetup/holidays/${row.holidayId}`, row)
      : this.http.post<TaHoliday[]>(`${this.base}/api/tasetup/holidays`, row);
  }
  deleteHoliday(id: number, year: number | null): Observable<TaHoliday[]> {
    let params = new HttpParams();
    if (year) params = params.set('year', year);
    return this.http.delete<TaHoliday[]>(`${this.base}/api/tasetup/holidays/${id}`, { params });
  }

  // ---- Punches ----
  punches(filter: TaPunchSearch): Observable<TaPunch[]> {
    return this.http.post<TaPunch[]>(`${this.base}/api/tapunches/search`, filter);
  }
  addPunch(dto: TaPunchAdd): Observable<unknown> {
    return this.http.post(`${this.base}/api/tapunches`, dto);
  }
  deletePunch(id: number): Observable<unknown> {
    return this.http.delete(`${this.base}/api/tapunches/${id}`);
  }
  // The import template (.xlsx): number, date and time, in / out
  importTemplate(lang: string): Observable<Blob> {
    return this.http.get(`${this.base}/api/tapunches/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importLog(file: File, lang: string, save: boolean, process: boolean): Observable<TaImportCheck> {
    const form = new FormData();
    form.append('file', file, file.name);
    form.append('lang', lang);
    if (save) form.append('process', String(process));
    return this.http.post<TaImportCheck>(`${this.base}/api/tapunches/import${save ? '' : '/check'}`, form);
  }

  // ---- Processing (the daily sheet's permission) ----
  process(dto: TaProcess): Observable<TaProcessResult> {
    return this.http.post<TaProcessResult>(`${this.base}/api/hrattendance/process`, dto);
  }

  // ---- Clock page ----
  clock(): Observable<TaClock> {
    return this.http.get<TaClock>(`${this.base}/api/taclock`);
  }
  clockPunch(direction: 'I' | 'O', position: TaPosition | null): Observable<TaClock> {
    return this.http.post<TaClock>(`${this.base}/api/taclock`, { direction, ...(position ?? {}) });
  }
}
