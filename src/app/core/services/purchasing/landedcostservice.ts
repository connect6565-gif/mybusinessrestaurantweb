import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CostOverheadType, Currency, LandedCost, LandedCostLine, LandedCostListItem, LandedCostReceiving, LandedCostSave, LandedCostSearch, PostingAccount,
} from '../../../shared/interfaces/landed-cost';

// Foreign purchases and landed costs: currencies (api/currencies), cost overhead types (api/costoverheadtypes) and
// landed cost documents (api/landedcosts). Saving a list returns the whole list again.
@Injectable({
  providedIn: 'root',
})
export class LandedCostService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.baseUrl;

  // The currencies, shared by the purchase order, receiving and landed cost pages (refreshed when changed here); the
  // inactive ones are kept for the documents already in them
  private allCurrencies$: Observable<Currency[]> | null = null;

  allCurrencies(): Observable<Currency[]> {
    return this.allCurrencies$ ??= this.http.get<Currency[]>(`${this.base}/api/currencies`).pipe(shareReplay(1));
  }

  // ---- Currencies ----
  currencies(): Observable<Currency[]> {
    return this.http.get<Currency[]>(`${this.base}/api/currencies`);
  }
  saveCurrency(c: Currency): Observable<Currency[]> {
    this.allCurrencies$ = null;
    return c.currencyId
      ? this.http.put<Currency[]>(`${this.base}/api/currencies/${c.currencyId}`, c)
      : this.http.post<Currency[]>(`${this.base}/api/currencies`, c);
  }
  deleteCurrency(id: number): Observable<Currency[]> {
    this.allCurrencies$ = null;
    return this.http.delete<Currency[]>(`${this.base}/api/currencies/${id}`);
  }

  // ---- Cost overhead types ----
  overheadTypes(activeOnly = false): Observable<CostOverheadType[]> {
    return this.http.get<CostOverheadType[]>(`${this.base}/api/costoverheadtypes`, { params: { activeOnly } });
  }
  saveOverheadType(t: CostOverheadType): Observable<CostOverheadType[]> {
    return t.overheadTypeId
      ? this.http.put<CostOverheadType[]>(`${this.base}/api/costoverheadtypes/${t.overheadTypeId}`, t)
      : this.http.post<CostOverheadType[]>(`${this.base}/api/costoverheadtypes`, t);
  }
  deleteOverheadType(id: number): Observable<CostOverheadType[]> {
    return this.http.delete<CostOverheadType[]>(`${this.base}/api/costoverheadtypes/${id}`);
  }
  postingAccounts(): Observable<PostingAccount[]> {
    return this.http.get<PostingAccount[]>(`${this.base}/api/costoverheadtypes/accounts`);
  }

  // ---- Landed costs ----
  search(filter: LandedCostSearch): Observable<LandedCostListItem[]> {
    return this.http.post<LandedCostListItem[]>(`${this.base}/api/landedcosts/search`, filter);
  }
  get(id: number): Observable<LandedCost> {
    return this.http.get<LandedCost>(`${this.base}/api/landedcosts/${id}`);
  }
  receivingOptions(poId?: number | null, supplierId?: number | null, search?: string | null): Observable<LandedCostReceiving[]> {
    const params: Record<string, string> = {};
    if (poId) params['poId'] = String(poId);
    if (supplierId) params['supplierId'] = String(supplierId);
    if (search) params['search'] = search;
    return this.http.get<LandedCostReceiving[]>(`${this.base}/api/landedcosts/receivings`, { params });
  }
  lines(receivingIds: number[]): Observable<LandedCostLine[]> {
    return this.http.get<LandedCostLine[]>(`${this.base}/api/landedcosts/lines`, { params: { ids: receivingIds.join(',') } });
  }
  save(id: number, dto: LandedCostSave): Observable<LandedCost> {
    return id
      ? this.http.put<LandedCost>(`${this.base}/api/landedcosts/${id}`, dto)
      : this.http.post<LandedCost>(`${this.base}/api/landedcosts`, dto);
  }
  post(id: number): Observable<LandedCost> {
    return this.http.post<LandedCost>(`${this.base}/api/landedcosts/${id}/post`, {});
  }
  unpost(id: number): Observable<LandedCost> {
    return this.http.post<LandedCost>(`${this.base}/api/landedcosts/${id}/unpost`, {});
  }
  cancel(id: number): Observable<LandedCost> {
    return this.http.post<LandedCost>(`${this.base}/api/landedcosts/${id}/cancel`, {});
  }
}
