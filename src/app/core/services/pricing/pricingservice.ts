import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// ---- Location prices and special prices (api/locationprices, api/specialprices) ----

// One product unit on the Location Prices page: its own prices and the location's (null = not set there)
export interface LocationPriceRow {
  productId: number;
  productName: string | null;
  productActive: boolean;
  categoryId: number | null;
  categoryName: string | null;
  unitId: number;
  unitName: string | null;
  factor: number;
  barcode: string | null;
  unitSell: number;
  unitPurchasePrice: number;
  locationSell: number | null;
  locationPurchasePrice: number | null;
}

export interface LocationPriceSave {
  productId: number;
  unitId: number;
  unitSell: number | null;              // null = the product's own sell price applies there
  unitPurchasePrice: number | null;
}

export interface LocationPurchasePrice {
  productId: number;
  unitId: number;
  unitPurchasePrice: number;
}

// 0 all, 1 current, 2 upcoming, 3 ended
export type SpecialPriceState = 0 | 1 | 2 | 3;

export interface SpecialPrice {
  specialPriceId: number;
  productId: number;
  productName?: string | null;
  unitId: number;
  unitName?: string | null;
  barcode?: string | null;
  unitSell?: number;                    // the unit's own price
  locationId: number | null;            // null = all locations
  locationName?: string | null;
  specialPrice: number;
  dateFrom: string;                     // yyyy-MM-dd
  dateTo: string;                       // the last day it applies
  forPos: boolean;
  forOnline: boolean;
  isActive: boolean;
  note: string | null;
  state?: SpecialPriceState;
}

@Injectable({ providedIn: 'root' })
export class PricingService {
  private readonly http = inject(HttpClient);
  private readonly locationUrl = `${environment.baseUrl}/api/locationprices`;
  private readonly specialUrl = `${environment.baseUrl}/api/specialprices`;

  locationPrices(locationId: number): Observable<LocationPriceRow[]> {
    return this.http.get<LocationPriceRow[]>(`${this.locationUrl}/${locationId}`);
  }

  saveLocationPrices(locationId: number, prices: LocationPriceSave[]): Observable<LocationPriceRow[]> {
    return this.http.put<LocationPriceRow[]>(`${this.locationUrl}/${locationId}`, prices);
  }

  // The purchase prices set at a location (purchase orders / receiving fill them in)
  locationPurchasePrices(locationId: number): Observable<LocationPurchasePrice[]> {
    return this.http.get<LocationPurchasePrice[]>(`${this.locationUrl}/${locationId}/purchase`);
  }

  searchSpecialPrices(filter: { search?: string | null; locationId?: number | null; state: SpecialPriceState }): Observable<SpecialPrice[]> {
    return this.http.post<SpecialPrice[]>(`${this.specialUrl}/search`, filter);
  }

  saveSpecialPrice(price: SpecialPrice): Observable<{ specialPriceId: number }> {
    return this.http.post<{ specialPriceId: number }>(this.specialUrl, price);
  }

  deleteSpecialPrice(id: number): Observable<void> {
    return this.http.delete<void>(`${this.specialUrl}/${id}`);
  }
}

// The purchase prices of a location as a lookup: productId:unitId -> price
export function purchasePriceMap(rows: LocationPurchasePrice[]): Map<string, number> {
  return new Map(rows.map(r => [`${r.productId}:${r.unitId}`, r.unitPurchasePrice]));
}
