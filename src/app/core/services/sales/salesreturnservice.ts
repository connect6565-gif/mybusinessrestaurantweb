import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { SalesReturn, SalesReturnCreate, SalesReturnListItem, SalesReturnOrder, SalesReturnPreview, SalesReturnSearch } from '../../../shared/interfaces/sales-return';

// Sales > Sales Returns (api/salesreturns)
@Injectable({
  providedIn: 'root',
})
export class Salesreturnservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/salesreturns`;

  // The order with what can still come back and the refund per unit
  order(orderId: number): Observable<SalesReturnOrder> {
    return this.httpClient.get<SalesReturnOrder>(`${this.url}/order/${orderId}`);
  }

  // What the chosen lines would refund, worked out exactly as the save will (nothing is saved)
  preview(dto: SalesReturnCreate): Observable<SalesReturnPreview> {
    return this.httpClient.post<SalesReturnPreview>(`${this.url}/preview`, dto);
  }

  // The refund is worked out by the API; the saved return comes back
  create(dto: SalesReturnCreate): Observable<SalesReturn> {
    return this.httpClient.post<SalesReturn>(this.url, dto);
  }

  get(id: number): Observable<SalesReturn> {
    return this.httpClient.get<SalesReturn>(`${this.url}/${id}`);
  }

  receipt(id: number, lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.url}/${id}/receipt`, { params: { lang }, responseType: 'blob' });
  }

  cancel(id: number): Observable<SalesReturn> {
    return this.httpClient.post<SalesReturn>(`${this.url}/${id}/cancel`, {});
  }

  search(filter: SalesReturnSearch): Observable<SalesReturnListItem[]> {
    return this.httpClient.post<SalesReturnListItem[]>(`${this.url}/search`, filter);
  }
}
