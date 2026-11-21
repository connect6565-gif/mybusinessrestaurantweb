import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Transfer } from '../../../shared/interfaces/transfer';
import { TransferStatusDto } from '../../../shared/dto/transfer-status-dto';
import { LocationDropdownDto } from '../../../shared/dto/location-dropdown-dto';
import { environment } from '../../environments/environment';
import { PrintLanguage } from '../../../shared/utils/open-pdf';

@Injectable({
  providedIn: 'root',
})
export class Transferservice {

  private readonly httpClient = inject(HttpClient);

  // Returns { message, transferId, transferCode }
  saveTransfer(transfer: Transfer): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/transfer`, transfer);
  }

  // The backend rejects the request if id !== transfer.transferId
  updateTransfer(id: number, transfer: Transfer): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/transfer/${id}`, transfer);
  }

  getTransferById(id: number): Observable<Transfer> {
    return this.httpClient.get<Transfer>(`${environment.baseUrl}/api/transfer/${id}`);
  }

  getTransfers(): Observable<Transfer[]> {
    return this.httpClient.get<Transfer[]>(`${environment.baseUrl}/api/transfer`);
  }

  // Saved (1) -> Posted (2): moves the stock. Business rule failures come back as 400 { message }.
  postTransfer(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/transfer/${id}/post`, { userId });
  }

  // Posted (2) -> Saved (1): reverses the stock. Fails if the transferred stock has already been used.
  unpostTransfer(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/transfer/${id}/unpost`, { userId });
  }

  // Saved (1) -> Cancelled (3). Final; a posted transfer must be unposted first.
  cancelTransfer(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/transfer/${id}/cancel`, { userId });
  }

  // PDF of the document; lang 'ar' prints Arabic (right-to-left), 'en' English.
  printTransfer(id: number, lang: PrintLanguage): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/transfer/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  // NOTE: TransferController does not expose a delete endpoint -
  // add one on the backend first if you need it here.

  transferSearch(filters: any): Observable<any[]> {
    const formData = new FormData();

    // Mapping fields precisely to your C# TransferSearchDto properties (case-insensitive in ASP.NET Core)
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    if (filters.transferCode) {
      formData.append('transferCode', filters.transferCode);
    }
    if (filters.fromLocationId) {
      formData.append('fromLocationId', filters.fromLocationId);
    }
    if (filters.toLocationId) {
      formData.append('toLocationId', filters.toLocationId);
    }
    if (filters.transferStatusId) {
      formData.append('transferStatusId', filters.transferStatusId);
    }

    return this.httpClient.post<any[]>(`${environment.baseUrl}/api/transfer/search`, formData);
  }

  getTransferStatus(): Observable<TransferStatusDto[]> {
    return this.httpClient.get<TransferStatusDto[]>(`${environment.baseUrl}/api/transfer/transferstatus/dropdown`);
  }

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${environment.baseUrl}/api/transfer/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${environment.baseUrl}/api/transfer/import/read`, form);
  }

  getLocations(): Observable<LocationDropdownDto[]> {
    return this.httpClient.get<LocationDropdownDto[]>(`${environment.baseUrl}/api/transfer/location/dropdown`);
  }
}
