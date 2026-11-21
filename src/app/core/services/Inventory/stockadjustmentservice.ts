import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { StockAdjustment } from '../../../shared/interfaces/stock-adjustment';
import { AdjustmentStatusDto } from '../../../shared/dto/adjustment-status-dto';
import { AdjustmentReasonDto } from '../../../shared/dto/adjustment-reason-dto';
import { LocationDropdownDto } from '../../../shared/dto/location-dropdown-dto';
import { environment } from '../../environments/environment';
import { PrintLanguage } from '../../../shared/utils/open-pdf';

@Injectable({
  providedIn: 'root',
})
export class Stockadjustmentservice {

  private readonly httpClient = inject(HttpClient);

  // Returns { message, adjustmentId, adjustmentCode }
  saveAdjustment(adjustment: StockAdjustment): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/stockadjustment`, adjustment);
  }

  // The backend rejects the request if id !== adjustment.adjustmentId
  updateAdjustment(id: number, adjustment: StockAdjustment): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/stockadjustment/${id}`, adjustment);
  }

  getAdjustmentById(id: number): Observable<StockAdjustment> {
    return this.httpClient.get<StockAdjustment>(`${environment.baseUrl}/api/stockadjustment/${id}`);
  }

  getAdjustments(): Observable<StockAdjustment[]> {
    return this.httpClient.get<StockAdjustment[]>(`${environment.baseUrl}/api/stockadjustment`);
  }

  // Draft (1) -> Approved (2): posts the stock; the server recalculates the differences
  // from the live stock balance. Business rule failures come back as 400 { message }.
  postAdjustment(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/stockadjustment/${id}/post`, { userId });
  }

  // Approved (2) -> Draft (1): reverses the stock.
  unpostAdjustment(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/stockadjustment/${id}/unpost`, { userId });
  }

  // Draft (1) -> Cancelled (3). Final; an approved adjustment must be unposted first.
  cancelAdjustment(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/stockadjustment/${id}/cancel`, { userId });
  }

  // PDF of the document; lang 'ar' prints Arabic (right-to-left), 'en' English.
  printAdjustment(id: number, lang: PrintLanguage): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/stockadjustment/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  // NOTE: StockAdjustmentController does not expose a delete endpoint -
  // add one on the backend first if you need it here.

  adjustmentSearch(filters: any): Observable<any[]> {
    const formData = new FormData();

    // Mapping fields to the C# StockAdjustmentSearchDto properties (case-insensitive in ASP.NET Core)
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    if (filters.adjustmentCode) {
      formData.append('adjustmentCode', filters.adjustmentCode);
    }
    if (filters.locationId) {
      formData.append('locationId', filters.locationId);
    }
    if (filters.adjustmentStatusId) {
      formData.append('adjustmentStatusId', filters.adjustmentStatusId);
    }
    if (filters.adjustmentReasonId) {
      formData.append('adjustmentReasonId', filters.adjustmentReasonId);
    }

    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/stockadjustment/search`, formData);
  }

  getAdjustmentStatus(): Observable<AdjustmentStatusDto[]> {
    return this.httpClient.get<AdjustmentStatusDto[]>(`${environment.baseUrl}/api/stockadjustment/adjustmentstatus/dropdown`);
  }

  getAdjustmentReasons(): Observable<AdjustmentReasonDto[]> {
    return this.httpClient.get<AdjustmentReasonDto[]>(`${environment.baseUrl}/api/stockadjustment/adjustmentreason/dropdown`);
  }

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/stockadjustment/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${environment.baseUrl}/api/stockadjustment/import/read`, form);
  }

  getLocations(): Observable<LocationDropdownDto[]> {
    return this.httpClient.get<LocationDropdownDto[]>(`${environment.baseUrl}/api/stockadjustment/location/dropdown`);
  }
}
