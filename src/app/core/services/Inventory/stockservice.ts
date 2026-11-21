import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { StockBalance } from '../../../shared/interfaces/stock-balance';
import { StockMovement, StockMovementSearch } from '../../../shared/interfaces/stock-movement';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class Stockservice {

  private readonly httpClient = inject(HttpClient);

  // Stock on hand; leave a filter out (null) to get every location / item.
  getBalance(locationId?: number | null, itemId?: number | null): Observable<StockBalance[]> {
    let params = new HttpParams();
    if (locationId) {
      params = params.set('locationId', locationId);
    }
    if (itemId) {
      params = params.set('itemId', itemId);
    }
    return this.httpClient.get<StockBalance[]>(`${environment.baseUrl}/api/stock/balance`, { params });
  }

  // Item card: posted movements in movement order, each with the running balance after it.
  // Mapped to the C# StockMovementSearchDto (form fields, case-insensitive in ASP.NET Core).
  searchMovements(filters: StockMovementSearch): Observable<StockMovement[]> {
    const formData = new FormData();
    if (filters.itemId) {
      formData.append('itemId', String(filters.itemId));
    }
    if (filters.locationId) {
      formData.append('locationId', String(filters.locationId));
    }
    if (filters.transactionType) {
      formData.append('transactionType', filters.transactionType);
    }
    if (filters.dateFrom) {
      formData.append('dateFrom', filters.dateFrom);
    }
    if (filters.dateTo) {
      formData.append('dateTo', filters.dateTo);
    }
    return this.httpClient.post<StockMovement[]>(`${environment.baseUrl}/api/stock/movements/search`, formData);
  }
}
