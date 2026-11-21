import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  LoyaltyMember, LoyaltyMemberListItem, LoyaltyMemberSave, LoyaltyPosMember, LoyaltySettings, LoyaltyTier
} from '../../../shared/interfaces/loyalty';

// Loyalty points and membership (api/loyalty): the setup (settings, tiers), the members, and the POS / shop look-ups.
// Earning and paying with points happen in the sale itself (the API's procedures).
@Injectable({
  providedIn: 'root',
})
export class LoyaltyService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/loyalty`;

  settings(): Observable<LoyaltySettings> {
    return this.http.get<LoyaltySettings>(`${this.url}/settings`);
  }

  saveSettings(s: Pick<LoyaltySettings, 'enabled' | 'pointValue' | 'minRedeem' | 'expiryMonths'>): Observable<LoyaltySettings> {
    return this.http.put<LoyaltySettings>(`${this.url}/settings`, s);
  }

  tiers(): Observable<LoyaltyTier[]> {
    return this.http.get<LoyaltyTier[]>(`${this.url}/tiers`);
  }

  saveTier(t: LoyaltyTier): Observable<{ tierId: number }> {
    return this.http.post<{ tierId: number }>(`${this.url}/tiers`, t);
  }

  deleteTier(id: number): Observable<unknown> {
    return this.http.delete(`${this.url}/tiers/${id}`);
  }

  searchMembers(f: { search?: string | null; tierId?: number | null; status?: number | null }): Observable<LoyaltyMemberListItem[]> {
    return this.http.post<LoyaltyMemberListItem[]>(`${this.url}/members/search`, f);
  }

  member(customerId: number): Observable<LoyaltyMember> {
    return this.http.get<LoyaltyMember>(`${this.url}/members/${customerId}`);
  }

  saveMember(customerId: number, m: LoyaltyMemberSave): Observable<LoyaltyMember> {
    return this.http.put<LoyaltyMember>(`${this.url}/members/${customerId}`, m);
  }

  adjust(customerId: number, points: number, note: string): Observable<LoyaltyMember> {
    return this.http.post<LoyaltyMember>(`${this.url}/members/${customerId}/adjust`, { points, note });
  }

  // The POS: a member by card no. / phone, or the chosen customer (404: not a member)
  find(code: string | null, customerId?: number | null): Observable<LoyaltyPosMember> {
    let params = new HttpParams();
    if (code) params = params.set('code', code);
    if (customerId) params = params.set('customerId', customerId);
    return this.http.get<LoyaltyPosMember>(`${this.url}/find`, { params });
  }

  // The shop: the signed-in customer's membership (null: not a member, or loyalty is off)
  me(): Observable<LoyaltyPosMember | null> {
    return this.http.get<LoyaltyPosMember | null>(`${this.url}/me`);
  }
}
