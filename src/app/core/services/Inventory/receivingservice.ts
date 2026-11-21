import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { Receiving } from '../../../shared/interfaces/receiving';
import { PaymentType } from '../../../shared/interfaces/payment-type';
import { ReceivingType } from '../../../shared/interfaces/receiving-type';
import { ReceivingStatus } from '../../../shared/interfaces/receiving-status';
import { environment } from '../../environments/environment';
import { PrintLanguage } from '../../../shared/utils/open-pdf';
@Injectable({
  providedIn: 'root',
})
export class Receivingservice {
  private readonly httpClient = inject(HttpClient);

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/receiving/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${environment.baseUrl}/api/receiving/import/read`, form);
  }

  saveReceiving(receiving: Receiving): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/receiving`, receiving);
  }

  updateReceiving(id: number, receiving: Receiving): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/receiving/${id}`, receiving);
  }

  getReceivingById(id: number): Observable<Receiving> {
    return this.httpClient.get<Receiving>(`${environment.baseUrl}/api/receiving/${id}`);
  }

  getReceivings(): Observable<Receiving[]> {
    return this.httpClient.get<Receiving[]>(`${environment.baseUrl}/api/receiving`);
  }

  // Saved (1) -> Posted (2): posts the stock. Business rule failures come back as 400 { message }.
  postReceiving(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/receiving/${id}/post`, { userId });
  }

  // Posted (2) -> Saved (1): reverses the stock. Fails if the received stock has already been used.
  unpostReceiving(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/receiving/${id}/unpost`, { userId });
  }

  // Saved (1) -> Cancelled (3). Final; a posted receiving must be unposted first.
  cancelReceiving(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/receiving/${id}/cancel`, { userId });
  }

  // PDF of the document; lang 'ar' prints Arabic (right-to-left), 'en' English.
  printReceiving(id: number, lang: PrintLanguage): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/receiving/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  // NOTE: ReceivingController does not expose a delete endpoint (same as VouchersController) -
  // add one on the backend first if you need it here.

  receivingSearch(filters: any): Observable<any[]> {
    const formData = new FormData();

    // Mapping fields precisely to your C# ReceivingSearchDto properties (case-insensitive in ASP.NET Core)
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    if (filters.receivingCode) {
      formData.append('receivingCode', filters.receivingCode);
    }
    if (filters.supplierId) {
      formData.append('supplierId', filters.supplierId);
    }
    if (filters.receivingStatusId) {
      formData.append('receivingStatusId', filters.receivingStatusId);
    }
    if (filters.receivingTypeId) {
      formData.append('receivingTypeId', filters.receivingTypeId);
    }
    // false: the local receivings, true: the import ones, none: all
    if (typeof filters.isImport === 'boolean') {
      formData.append('isImport', String(filters.isImport));
    }

    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/receiving/search`, formData);
  }

  getPaymentTypes(): Observable<PaymentType[]> {
    return this.httpClient.get<PaymentType[]>(`${environment.baseUrl}/api/receiving/paymenttype/dropdown`);
  }

  getReceivingTypes(): Observable<ReceivingType[]> {
    return this.httpClient.get<ReceivingType[]>(`${environment.baseUrl}/api/receiving/receivingtype/dropdown`);
  }

  getReceivingStatus(): Observable<ReceivingStatus[]> {
    return this.httpClient.get<ReceivingStatus[]>(`${environment.baseUrl}/api/receiving/receivingstatus/dropdown`);
  }
}
