import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// A product tracked by lot (lot no. + expiry date) or by serial number - one of them
export interface TrackedProduct {
  productId: number;
  trackLots: boolean;
  trackSerials: boolean;
}

// A serial scanned at the till: its product (the base unit's barcode) when it is in stock there
export interface SerialForSale {
  productId: number;
  serialNo: string;
  unitBarcode: string | null;
  problem: 'elsewhere' | 'out' | null;   // in stock at another location / not in stock
}

// The serials of a product in stock at a location (a sales invoice / transfer line chooses from them) and its units
// there without a serial (stock from before tracking)
export interface SerialsInStock {
  serials: { serialNo: string; inSince: string | null }[];
  unregistered: number;
}

export interface SerialMovement {
  movementDate: string;
  transactionType: string;
  transactionId: number;
  isReversal: boolean;
  direction: 'I' | 'O';
  locationId: number;
  locationName: string | null;
  documentCode: string | null;
  partyName: string | null;
}

export interface SerialInfo {
  serialId: number;
  serialNo: string;
  itemId: number;
  productCode: string | null;
  productName: string | null;
  inStock: boolean;
  locationId: number | null;
  locationName: string | null;
  createdAt: string;
  history: SerialMovement[];
}

// Lot / serial tracking (api/lots): which products are tracked and how, turning it on / off, and the serials.
// Stock of a lot product leaves the earliest expiry first; a serial product's units are scanned at the till (the other
// documents take the oldest serials in stock).
@Injectable({
  providedIn: 'root',
})
export class LotService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/lots`;

  trackedProducts(): Observable<TrackedProduct[]> {
    return this.http.get<TrackedProduct[]>(`${this.url}/tracked`);
  }

  setTracking(productId: number, trackLots: boolean, trackSerials: boolean): Observable<unknown> {
    return this.http.put(`${this.url}/products/${productId}`, { trackLots, trackSerials });
  }

  findSerial(serial: string, locationId: number): Observable<SerialForSale> {
    return this.http.get<SerialForSale>(`${this.url}/serials/find`, { params: { serial, locationId } });
  }

  serialsInStock(productId: number, locationId: number): Observable<SerialsInStock> {
    return this.http.get<SerialsInStock>(`${this.url}/serials/in-stock`, { params: { productId, locationId } });
  }

  lookupSerial(serial: string): Observable<SerialInfo[]> {
    return this.http.get<SerialInfo[]>(`${this.url}/serials/lookup`, { params: { serial } });
  }
}
