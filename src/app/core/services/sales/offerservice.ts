import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { OfferType, PosOffer } from '../../../shared/utils/offers';

// POS offers (api/offers): buy X get Y free, buy X get another item, mix & match, multi-buy price
export interface OfferItem {
  role: 'B' | 'G';              // buy, get (OTHER)
  productId: number | null;
  categoryId: number | null;    // with its sub-categories
  name?: string | null;         // read only
  barcode?: string | null;
  productCode?: string | null;
}

export interface Offer {
  offerId: number;              // 0 = new
  code: string | null;
  nameEn: string | null;
  nameAr: string | null;
  offerType: OfferType;
  buyQty: number;
  getQty: number;
  rewardPercent: number;        // 100 = free
  bundlePrice: number | null;   // MULTI
  maxPerSale: number | null;    // null = no limit
  priority: number;             // lower goes first
  startDate: string | null;
  endDate: string | null;
  allLocations: boolean;
  isActive: boolean;
  note: string | null;
  timesUsed?: number;
  items: OfferItem[];
  locationIds: number[];
}

export interface OfferListItem {
  offerId: number;
  code: string | null;
  name: string | null;
  offerType: OfferType;
  buyQty: number;
  getQty: number;
  rewardPercent: number;
  bundlePrice: number | null;
  maxPerSale: number | null;
  priority: number;
  startDate: string | null;
  endDate: string | null;
  allLocations: boolean;
  isActive: boolean;
  itemCount: number;
  locationCount: number;
  timesUsed: number;
}

@Injectable({ providedIn: 'root' })
export class OfferService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/offers`;

  // state: 0 all, 1 current, 2 upcoming, 3 ended, 4 inactive
  search(search: string | null, state: number): Observable<OfferListItem[]> {
    return this.http.post<OfferListItem[]>(`${this.baseUrl}/search`, { search, state });
  }

  get(id: number): Observable<Offer> {
    return this.http.get<Offer>(`${this.baseUrl}/${id}`);
  }

  // 400 { message } for an offer that cannot work
  save(offer: Offer): Observable<{ offerId: number }> {
    return this.http.post<{ offerId: number }>(this.baseUrl, offer);
  }

  // 400 { message } once sales used it
  delete(id: number): Observable<any> {
    return this.http.delete(`${this.baseUrl}/${id}`);
  }

  // What the POS works the offers out with (the till's location)
  posList(locationId: number): Observable<PosOffer[]> {
    return this.http.get<PosOffer[]>(`${this.baseUrl}/pos`, { params: { locationId } });
  }
}
