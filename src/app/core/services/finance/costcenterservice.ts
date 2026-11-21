import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Costcenter } from '../../../shared/interfaces/costcenter';

// Accounting > Cost Centers (api/CostCenters)
@Injectable({
  providedIn: 'root',
})
export class Costcenterservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/CostCenters`;

  getAll(): Observable<Costcenter[]> {
    return this.httpClient.get<Costcenter[]>(this.url);
  }

  getById(id: number): Observable<Costcenter> {
    return this.httpClient.get<Costcenter>(`${this.url}/${id}`);
  }

  insert(costCenter: Omit<Costcenter, 'costCenterId'>): Observable<Costcenter> {
    return this.httpClient.post<Costcenter>(this.url, costCenter);
  }

  update(id: number, costCenter: Costcenter): Observable<Costcenter> {
    return this.httpClient.put<Costcenter>(`${this.url}/${id}`, costCenter);
  }

  // Refused (400) when vouchers use it
  delete(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${this.url}/${id}`);
  }
}
