import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Company } from '../../../shared/interfaces/company';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root',
})
export class Companyservice {

  private readonly httpClient = inject(HttpClient)

  getCompanyInfo(): Observable<Company | null> {
    // Assuming API returns one company only (id=1 for example)
    return this.httpClient.get<Company>(`${environment.baseUrl}/api/company`);
  }

  insert(formData: FormData): Observable<any> {
    return this.httpClient.post(`${environment.baseUrl}/api/company`, formData);
  }

  update(formData: FormData): Observable<any> {
    return this.httpClient.put(`${environment.baseUrl}/api/company`, formData);
  }
}
