import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { ShiftCashier, ShiftRead, ShiftTerminal, ZReportListItem } from '../../../shared/interfaces/shift-read';

// Sales > X Read / Z Read (api/shiftreads), per location, or per user (cashierId) or per POS terminal
// (terminalId) of it - one or the other; both null = the whole location
@Injectable({
  providedIn: 'root',
})
export class Shiftreadservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/shiftreads`;

  // The users who sold at the location, with their sales not in a Z yet
  cashiers(locationId: number): Observable<ShiftCashier[]> {
    return this.httpClient.get<ShiftCashier[]>(`${this.url}/cashiers`, { params: { locationId } });
  }

  // The terminals of the location, with their sales not in a Z yet
  terminals(locationId: number): Observable<ShiftTerminal[]> {
    return this.httpClient.get<ShiftTerminal[]>(`${this.url}/terminals`, { params: { locationId } });
  }

  // X read: the open sales (changes nothing)
  xRead(locationId: number, cashierId: string | null, terminalId: number | null = null): Observable<ShiftRead> {
    return this.httpClient.get<ShiftRead>(`${this.url}/x`, { params: this.scope(locationId, cashierId, terminalId) });
  }

  xPrint(locationId: number, cashierId: string | null, lang: string, terminalId: number | null = null): Observable<Blob> {
    return this.httpClient.get(`${this.url}/x/print`, { params: { ...this.scope(locationId, cashierId, terminalId), lang }, responseType: 'blob' });
  }

  // Z read: closes the open sales; returns the closed Z
  zClose(locationId: number, cashierId: string | null, countedCash: number | null, terminalId: number | null = null): Observable<ShiftRead> {
    return this.httpClient.post<ShiftRead>(`${this.url}/z`, { locationId, cashierId: terminalId ? null : cashierId, terminalId, countedCash });
  }

  // cashierId: only that user's Zs; locationOnly: only the whole-location Zs
  zList(filter: { locationId?: number | null; cashierId?: string | null; terminalId?: number | null; locationOnly?: boolean;
                  dateFrom?: string | null; dateTo?: string | null }): Observable<ZReportListItem[]> {
    const params: Record<string, string> = {};
    if (filter.locationId) params['locationId'] = String(filter.locationId);
    if (filter.cashierId) params['cashierId'] = filter.cashierId;
    if (filter.terminalId) params['terminalId'] = String(filter.terminalId);
    if (filter.locationOnly) params['locationOnly'] = 'true';
    if (filter.dateFrom) params['dateFrom'] = filter.dateFrom;
    if (filter.dateTo) params['dateTo'] = filter.dateTo;
    return this.httpClient.get<ZReportListItem[]>(`${this.url}/z`, { params });
  }

  zGet(zReportId: number): Observable<ShiftRead> {
    return this.httpClient.get<ShiftRead>(`${this.url}/z/${zReportId}`);
  }

  zPrint(zReportId: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.url}/z/${zReportId}/print`, { params: { lang }, responseType: 'blob' });
  }

  private scope(locationId: number, cashierId: string | null, terminalId: number | null = null): Record<string, string | number> {
    return terminalId ? { locationId, terminalId } : cashierId ? { locationId, cashierId } : { locationId };
  }
}
