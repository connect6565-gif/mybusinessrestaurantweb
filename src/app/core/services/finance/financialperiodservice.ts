import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// A financial period: documents can be created, changed, posted or cancelled only in the dates of an open
// period - with no open period covering a date nothing can be saved with it. Dates come as 'yyyy-MM-dd'.
export interface FinancialPeriod {
  periodId: number;
  periodName: string;
  dateFrom: string;
  dateTo: string;
  isOpen: boolean;
  notes: string | null;
  financialYearId?: number | null;   // its master period: required (a period lies inside its master's dates)
  yearName?: string | null;
  closedAt?: string | null;
  closedByName?: string | null;
  changedAt?: string | null;
  changedByName?: string | null;
  savedDocuments?: number;     // saved (not posted) documents in it: it cannot be closed while there are any
}

// A master period (financial year, e.g. "2027-2028"): a required, unique name over the periods of its dates
export interface FinancialYear {
  financialYearId: number;
  yearName: string;
  dateFrom: string;
  dateTo: string;
  periods: number;
  openPeriods: number;
  closedAt?: string | null;            // closed at year end: nothing dated up to its last day can be saved
  closedByName?: string | null;
  closingNet?: number | null;          // + profit, - loss
  closingVoucherId?: number | null;
  closingVoucherCode?: string | null;  // none: there was nothing to close
}

export interface GenerateResult {
  added: number;              // new months
  linked: number;             // existing periods that joined the master
  financialYearId: number;
  periods: FinancialPeriod[];
}

// Whether work can be saved at all (any staff user may ask)
export interface FinancialPeriodStatus {
  periods: number;        // 0 = none set up: nothing can be saved
  openPeriods: number;
  todayOpen: boolean;     // an open period covers today
}

// Administration > Financial periods (api/financialperiods). Changes return the list again.
@Injectable({
  providedIn: 'root',
})
export class FinancialPeriodService {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/financialperiods`;

  // The last known status: the back-office layout warns when nothing (or nothing dated today) can be saved
  readonly status = signal<FinancialPeriodStatus | null>(null);

  refreshStatus(): void {
    this.httpClient.get<FinancialPeriodStatus>(`${this.url}/status`).subscribe({
      next: (s) => this.status.set(s),
      error: () => this.status.set(null)
    });
  }

  list(): Observable<FinancialPeriod[]> {
    return this.httpClient.get<FinancialPeriod[]>(this.url);
  }

  save(p: FinancialPeriod): Observable<FinancialPeriod[]> {
    return p.periodId
      ? this.httpClient.put<FinancialPeriod[]>(`${this.url}/${p.periodId}`, p)
      : this.httpClient.post<FinancialPeriod[]>(this.url, p);
  }

  setOpen(id: number, open: boolean): Observable<FinancialPeriod[]> {
    return this.httpClient.post<FinancialPeriod[]>(`${this.url}/${id}/${open ? 'open' : 'close'}`, {});
  }

  delete(id: number): Observable<FinancialPeriod[]> {
    return this.httpClient.delete<FinancialPeriod[]>(`${this.url}/${id}`);
  }

  // A master period of a calendar year and its 12 months
  generateYear(year: number, yearName: string): Observable<GenerateResult> {
    return this.httpClient.post<GenerateResult>(`${this.url}/year`, { year, yearName });
  }

  // A master period over a date range ('yyyy-MM-dd'), e.g. "2027-2028" from 2027-07-01 to 2028-06-30, and its months
  generateRange(yearName: string, dateFrom: string, dateTo: string): Observable<GenerateResult> {
    return this.httpClient.post<GenerateResult>(`${this.url}/range`, { yearName, dateFrom, dateTo });
  }

  years(): Observable<FinancialYear[]> {
    return this.httpClient.get<FinancialYear[]>(`${this.url}/years`);
  }

  renameYear(id: number, yearName: string): Observable<{ years: FinancialYear[]; periods: FinancialPeriod[] }> {
    return this.httpClient.put<{ years: FinancialYear[]; periods: FinancialPeriod[] }>(`${this.url}/years/${id}`, { yearName });
  }

  // Removes the master only: its periods stay
  deleteYear(id: number): Observable<{ years: FinancialYear[]; periods: FinancialPeriod[] }> {
    return this.httpClient.delete<{ years: FinancialYear[]; periods: FinancialPeriod[] }>(`${this.url}/years/${id}`);
  }
}
