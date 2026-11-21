import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { PurchaseOrder, PurchaseOrderOutstanding } from '../../../shared/interfaces/purchase-order';
import { environment } from '../../environments/environment';
import { PrintLanguage } from '../../../shared/utils/open-pdf';

@Injectable({
  providedIn: 'root',
})
export class Purchaseorderservice {

  private readonly httpClient = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/purchaseorder`;

  // ---- Lines from Excel: the template, and the rows of a file (the page matches them; nothing is saved) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.baseUrl}/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${this.baseUrl}/import/read`, form);
  }

  // Returns { message, poId, poCode }
  savePurchaseOrder(purchaseOrder: PurchaseOrder): Observable<any> {
    return this.httpClient.post(this.baseUrl, purchaseOrder);
  }

  // The backend rejects the request if id !== purchaseOrder.poId
  updatePurchaseOrder(id: number, purchaseOrder: PurchaseOrder): Observable<any> {
    return this.httpClient.put(`${this.baseUrl}/${id}`, purchaseOrder);
  }

  // Saved (1) -> Approved (2): the order can now be received
  approvePurchaseOrder(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${this.baseUrl}/${id}/post`, { userId });
  }

  // Approved (2) -> Saved (1); refused once anything has been received
  unpostPurchaseOrder(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${this.baseUrl}/${id}/unpost`, { userId });
  }

  // Saved (1) -> Cancelled (3)
  cancelPurchaseOrder(id: number, userId: string): Observable<any> {
    return this.httpClient.post(`${this.baseUrl}/${id}/cancel`, { userId });
  }

  // PDF of the order; lang 'ar' prints Arabic (right-to-left), 'en' English.
  printPurchaseOrder(id: number, lang: PrintLanguage): Observable<Blob> {
    return this.httpClient.get(`${this.baseUrl}/${id}/print`, { params: { lang }, responseType: 'blob' });
  }

  getPurchaseOrderById(id: number): Observable<PurchaseOrder> {
    return this.httpClient.get<PurchaseOrder>(`${this.baseUrl}/${id}`);
  }

  // Mapped to the C# PurchaseOrderSearchDto (form fields, case-insensitive in ASP.NET Core)
  purchaseOrderSearch(filters: any): Observable<PurchaseOrder[]> {
    const formData = new FormData();
    for (const key of ['dateFrom', 'dateTo', 'poCode', 'supplierId', 'locationId', 'poStatusId']) {
      if (filters[key]) {
        formData.append(key, filters[key]);
      }
    }
    // false: the local orders, true: the import orders, none: all
    if (typeof filters.isImport === 'boolean') formData.append('isImport', String(filters.isImport));
    return this.httpClient.post<PurchaseOrder[]>(`${this.baseUrl}/search`, formData);
  }

  // Orders that can still be received (Approved / Partially Received)
  getOpenPurchaseOrders(supplierId?: number | null, locationId?: number | null, isImport?: boolean): Observable<PurchaseOrder[]> {
    let params = new HttpParams();
    if (typeof isImport === 'boolean') params = params.set('isImport', isImport);
    if (supplierId) params = params.set('supplierId', supplierId);
    if (locationId) params = params.set('locationId', locationId);
    return this.httpClient.get<PurchaseOrder[]>(`${this.baseUrl}/open`, { params });
  }

  // What is still to be received on an open order, in each line's unit
  getOutstanding(id: number): Observable<PurchaseOrderOutstanding[]> {
    return this.httpClient.get<PurchaseOrderOutstanding[]>(`${this.baseUrl}/${id}/outstanding`);
  }
}
