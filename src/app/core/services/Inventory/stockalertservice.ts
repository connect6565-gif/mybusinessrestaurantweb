import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// Stock alerts (api/stockalerts): by product and location NEGATIVE, OUT, LOW (at / below the reorder level),
// OVER (above the most to keep); by lot EXPIRED and EXPIRING. Quantities in base units.
export type StockAlertType = 'NEGATIVE' | 'OUT' | 'EXPIRED' | 'LOW' | 'EXPIRING' | 'OVER';
// Most serious first (the order of the page, the bell and the e-mail)
export const STOCK_ALERT_TYPES: StockAlertType[] = ['NEGATIVE', 'OUT', 'EXPIRED', 'LOW', 'EXPIRING', 'OVER'];

export interface StockAlert {
  alertType: StockAlertType;
  severity: number;
  locationId: number;
  locationNameEn: string | null;
  locationNameAr: string | null;
  productId: number;
  productCode: string | null;
  productNameEn: string | null;
  productNameAr: string | null;
  categoryId: number | null;
  categoryNameEn: string | null;
  categoryNameAr: string | null;
  unitNameEn: string | null;
  unitNameAr: string | null;
  qtyOnHand: number;               // the lot's quantity for EXPIRED / EXPIRING
  minQty: number | null;
  maxQty: number | null;
  orderQty: number | null;         // up to the most to keep (or the reorder level)
  excessQty: number | null;        // above the most to keep
  lotId: number | null;
  lotNo: string | null;
  expiryDate: string | null;
  daysLeft: number | null;
  stockValue: number;
}

export interface StockAlertSummary {
  alertType: StockAlertType;
  severity: number;
  alerts: number;
  products: number;
}

export interface StockAlertSettings {
  expiryDays: number;
  emailEnabled: boolean;
  emailTo: string | null;
  emailHour: number;
  emailTypes: string;               // comma separated alert types
  emailLanguage: 'en' | 'ar';
  lastSent: string | null;
  lastError: string | null;
  smtpHost: string | null;
  smtpPort: number;
  smtpUser: string | null;
  hasPassword: boolean;             // the password itself is never sent back
  smtpPassword?: string | null;     // only when saving a new one
  clearPassword?: boolean;
  smtpSsl: boolean;
  smtpFrom: string | null;
  smtpFromName: string | null;
}

@Injectable({
  providedIn: 'root',
})
export class StockAlertService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/stockalerts`;

  alerts(type: StockAlertType | null, locationId: number | null, categoryId: number | null): Observable<StockAlert[]> {
    let params = new HttpParams();
    if (type) params = params.set('type', type);
    if (locationId) params = params.set('locationId', locationId);
    if (categoryId) params = params.set('categoryId', categoryId);
    return this.http.get<StockAlert[]>(this.url, { params });
  }

  summary(): Observable<StockAlertSummary[]> {
    return this.http.get<StockAlertSummary[]>(`${this.url}/summary`);
  }

  settings(): Observable<StockAlertSettings> {
    return this.http.get<StockAlertSettings>(`${this.url}/settings`);
  }

  saveSettings(s: StockAlertSettings): Observable<StockAlertSettings> {
    return this.http.put<StockAlertSettings>(`${this.url}/settings`, s);
  }

  testEmail(to: string | null): Observable<{ to: string[] }> {
    return this.http.post<{ to: string[] }>(`${this.url}/test-email`, { to });
  }

  sendNow(): Observable<{ to: string[] }> {
    return this.http.post<{ to: string[] }>(`${this.url}/send-now`, {});
  }
}
