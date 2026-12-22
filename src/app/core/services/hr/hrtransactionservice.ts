import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { HrOvertime, HrOvertimeHourly, HrOvertimeSave, HrTx, HrTxAction, HrTxKind, HrTxSave, HrTxSearch, HrTxSettings } from '../../../shared/interfaces/hr-transactions';

// Human Resources > Overtime, Salary adjustments, Loans & advances, Salary changes (api/hrtransactions).
// Rule errors are 400 { message }. The changes return the row.
@Injectable({
  providedIn: 'root',
})
export class HrTransactionService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.baseUrl}/api/hrtransactions`;

  search(kind: HrTxKind, s: HrTxSearch): Observable<HrTx[]> {
    return this.http.post<HrTx[]>(`${this.base}/${kind}/search`, s);
  }
  get(kind: HrTxKind, id: number): Observable<HrTx> {
    return this.http.get<HrTx>(`${this.base}/${kind}/${id}`);
  }
  save(kind: HrTxKind, id: number, dto: HrTxSave): Observable<HrTx> {
    return id ? this.http.put<HrTx>(`${this.base}/${kind}/${id}`, dto) : this.http.post<HrTx>(`${this.base}/${kind}`, dto);
  }
  action(kind: HrTxKind, id: number, action: HrTxAction): Observable<HrTx> {
    return this.http.post<HrTx>(`${this.base}/${kind}/${id}/${action}`, {});
  }

  // Overtime documents (the list rows have the totals; one document has its lines)
  overtimeSearch(s: HrTxSearch): Observable<HrOvertime[]> {
    return this.http.post<HrOvertime[]>(`${this.base}/overtime/search`, s);
  }
  overtimeHourly(): Observable<HrOvertimeHourly[]> {
    return this.http.get<HrOvertimeHourly[]>(`${this.base}/overtime/hourly`);
  }
  // Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved)
  overtimeImportTemplate(lang: string): Observable<Blob> {
    return this.http.get(`${this.base}/overtime/import/template`, { params: { lang }, responseType: 'blob' });
  }
  overtimeImportRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.http.post<{ rows: string[][] }>(`${this.base}/overtime/import/read`, form);
  }
  overtimeGet(id: number): Observable<HrOvertime> {
    return this.http.get<HrOvertime>(`${this.base}/overtime/${id}`);
  }
  overtimeSave(id: number, dto: HrOvertimeSave): Observable<HrOvertime> {
    return id ? this.http.put<HrOvertime>(`${this.base}/overtime/${id}`, dto) : this.http.post<HrOvertime>(`${this.base}/overtime`, dto);
  }
  overtimeAction(id: number, action: HrTxAction): Observable<HrOvertime> {
    return this.http.post<HrOvertime>(`${this.base}/overtime/${id}/${action}`, {});
  }

  settings(): Observable<HrTxSettings> {
    return this.http.get<HrTxSettings>(`${this.base}/settings`);
  }
  saveSettings(dto: HrTxSettings): Observable<HrTxSettings> {
    return this.http.put<HrTxSettings>(`${this.base}/settings`, dto);
  }
}
