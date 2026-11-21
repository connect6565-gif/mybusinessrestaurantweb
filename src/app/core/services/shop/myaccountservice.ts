import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { MarketingConsent, MyAccount, MyAccountOrder, MyAccountOrderDetail, MyAccountPoints } from '../../../shared/interfaces/my-account';

// The online shop's My account (api/shopaccount): always the signed-in account's own details, orders and points
@Injectable({
  providedIn: 'root',
})
export class MyAccountService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/shopaccount`;

  get(): Observable<MyAccount> {
    return this.http.get<MyAccount>(this.url);
  }

  save(details: { customerName: string; phone: string | null; address: string | null; city: string | null }): Observable<MyAccount> {
    return this.http.put<MyAccount>(this.url, details);
  }

  orders(): Observable<MyAccountOrder[]> {
    return this.http.get<MyAccountOrder[]>(`${this.url}/orders`);
  }

  order(id: number): Observable<MyAccountOrderDetail> {
    return this.http.get<MyAccountOrderDetail>(`${this.url}/orders/${id}`);
  }

  points(): Observable<MyAccountPoints[]> {
    return this.http.get<MyAccountPoints[]>(`${this.url}/points`);
  }

  // Marketing messages: the account's consent (optional; when it was given / withdrawn)
  marketing(): Observable<MarketingConsent> {
    return this.http.get<MarketingConsent>(`${environment.baseUrl}/api/marketing/consent`);
  }

  saveMarketing(consent: boolean): Observable<MarketingConsent> {
    return this.http.put<MarketingConsent>(`${environment.baseUrl}/api/marketing/consent`, { consent });
  }
}
