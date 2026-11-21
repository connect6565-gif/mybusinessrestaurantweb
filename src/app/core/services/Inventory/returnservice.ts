import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Return } from '../../../shared/interfaces/return';
import { ReturnStatusDto } from '../../../shared/dto/return-status-dto';
import { environment } from '../../environments/environment';
import { PrintLanguage } from '../../../shared/utils/open-pdf';

@Injectable({
  providedIn: 'root',
})
export class Returnservice {

  private readonly httpClient = inject(HttpClient);

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/return/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${environment.baseUrl}/api/return/import/read`, form);
  }

  saveReturn(returnEntity: Return): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/return`, returnEntity);
  }

  updateReturn(id: number, returnEntity: Return): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/return/${id}`, returnEntity);
  }

  getReturnById(id: number): Observable<Return> {
    return this.httpClient.get<Return>(`${environment.baseUrl}/api/return/${id}`);
  }

  getReturns(): Observable<Return[]> {
    return this.httpClient.get<Return[]>(`${environment.baseUrl}/api/return`);
  }

  // Saved (1) -> Posted (2): posts the stock. Business rule failures come back as 400 { message }.
  postReturn(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/return/${id}/post`, { userId });
  }

  // Posted (2) -> Saved (1): reverses the stock.
  unpostReturn(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/return/${id}/unpost`, { userId });
  }

  // Saved (1) -> Cancelled (3). Final; a posted return must be unposted first.
  cancelReturn(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/return/${id}/cancel`, { userId });
  }

  // PDF of the document; lang 'ar' prints Arabic (right-to-left), 'en' English.
  printReturn(id: number, lang: PrintLanguage): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/return/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  returnSearch(filters: any): Observable<any[]> {
    const formData = new FormData();

    // Mapping fields precisely to your C# ReturnSearchDto properties (case-insensitive in ASP.NET Core)
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    if (filters.returnCode) {
      formData.append('returnCode', filters.returnCode);
    }
    if (filters.supplierId) {
      formData.append('supplierId', filters.supplierId);
    }
    if (filters.returnStatusId) {
      formData.append('returnStatusId', filters.returnStatusId);
    }

    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/return/search`, formData);
  }

  getReturnStatus(): Observable<ReturnStatusDto[]> {
    return this.httpClient.get<ReturnStatusDto[]>(`${environment.baseUrl}/api/return/returnstatus/dropdown`);
  }
}
