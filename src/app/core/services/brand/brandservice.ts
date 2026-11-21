import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Brand } from '../../../shared/interfaces/brand';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class Brandservice {

  private readonly httpClient = inject(HttpClient);

  getAllBrands(): Observable<Brand[]> {
    return this.httpClient.get<Brand[]>(`${environment.baseUrl}/api/brand`)
  }

  brandInsert(formData: FormData) {
    return this.httpClient.post(`${environment.baseUrl}/api/brand`, formData);
  }

  brandUpdate(id: number, formData: FormData) {
    return this.httpClient.put(`${environment.baseUrl}/api/brand/${id}`, formData);
  }

  brandGetById(id: number): Observable<Brand> {
    return this.httpClient.get<Brand>(`${environment.baseUrl}/api/brand/${id}`)
  }

  // Refused (400 { message }) while products use the brand
  brandDelete(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${environment.baseUrl}/api/brand/${id}`);
  }

}
