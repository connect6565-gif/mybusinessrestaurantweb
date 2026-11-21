import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  KitchenFireLine, KitchenTicket, RestaurantCheck, RestaurantCheckPay, RestaurantCheckSave, RestaurantCheckSaved,
  RestaurantMenuItem, RestaurantModifierGroup, RestaurantPosMenu, RestaurantSettings, RestaurantTable, RestaurantTicketRef
} from '../../../shared/interfaces/restaurant';

// Restaurant POS: tables, open checks, kitchen tickets, modifiers, menu settings (api/restaurant)
@Injectable({
  providedIn: 'root',
})
export class RestaurantService {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/restaurant`;

  // ---- Set-up ----
  getSettings(): Observable<RestaurantSettings> {
    return this.httpClient.get<RestaurantSettings>(`${this.url}/settings`);
  }

  saveSettings(settings: RestaurantSettings): Observable<RestaurantSettings> {
    return this.httpClient.put<RestaurantSettings>(`${this.url}/settings`, settings);
  }

  // The tables of a location (null: of every location the user works at)
  getTables(locationId: number | null, activeOnly = false): Observable<RestaurantTable[]> {
    const params: Record<string, string> = { activeOnly: String(activeOnly) };
    if (locationId) params['locationId'] = String(locationId);
    return this.httpClient.get<RestaurantTable[]>(`${this.url}/tables`, { params });
  }

  saveTable(table: RestaurantTable): Observable<{ id: number }> {
    return this.httpClient.post<{ id: number }>(`${this.url}/tables`, table);
  }

  deleteTable(tableId: number): Observable<unknown> {
    return this.httpClient.delete(`${this.url}/tables/${tableId}`);
  }

  getModifierGroups(): Observable<RestaurantModifierGroup[]> {
    return this.httpClient.get<RestaurantModifierGroup[]>(`${this.url}/modifiers`);
  }

  saveModifierGroup(group: RestaurantModifierGroup): Observable<{ id: number }> {
    return this.httpClient.post<{ id: number }>(`${this.url}/modifiers`, group);
  }

  deleteModifierGroup(groupId: number): Observable<unknown> {
    return this.httpClient.delete(`${this.url}/modifiers/${groupId}`);
  }

  // Every product with its restaurant settings
  getMenu(): Observable<RestaurantMenuItem[]> {
    return this.httpClient.get<RestaurantMenuItem[]>(`${this.url}/menu`);
  }

  saveMenuItem(item: RestaurantMenuItem): Observable<unknown> {
    return this.httpClient.put(`${this.url}/menu/${item.productId}`, item);
  }

  // ---- POS and kitchen ----
  getPosMenu(): Observable<RestaurantPosMenu> {
    return this.httpClient.get<RestaurantPosMenu>(`${this.url}/pos-menu`);
  }

  getChecks(locationId: number): Observable<RestaurantCheck[]> {
    return this.httpClient.get<RestaurantCheck[]>(`${this.url}/checks`, { params: { locationId } });
  }

  getCheck(checkId: number): Observable<RestaurantCheck> {
    return this.httpClient.get<RestaurantCheck>(`${this.url}/checks/${checkId}`);
  }

  // Opens / saves a check; fire = the lines sent to the kitchen with it
  saveCheck(check: RestaurantCheckSave): Observable<RestaurantCheckSaved> {
    return this.httpClient.post<RestaurantCheckSaved>(`${this.url}/checks`, check);
  }

  splitCheck(checkId: number, split: {
    version: number; cart: string; itemCount: number; totalAmount: number;
    newCart: string; newItemCount: number; newTotalAmount: number; newLabel: string | null;
  }): Observable<{ newCheckId: number; version: number; newVersion: number }> {
    return this.httpClient.post<{ newCheckId: number; version: number; newVersion: number }>(`${this.url}/checks/${checkId}/split`, split);
  }

  voidCheck(checkId: number, version: number, reason: string | null, fire: KitchenFireLine[]): Observable<{ tickets: RestaurantTicketRef[] }> {
    return this.httpClient.post<{ tickets: RestaurantTicketRef[] }>(`${this.url}/checks/${checkId}/void`, { version, reason, fire });
  }

  payCheck(checkId: number, pay: RestaurantCheckPay): Observable<{ id: number; message: string }> {
    return this.httpClient.post<{ id: number; message: string }>(`${this.url}/checks/${checkId}/pay`, pay);
  }

  // station: undefined = every station, '' = the tickets without a station
  getKitchen(locationId: number, station?: string | null, servedMinutes = 30): Observable<KitchenTicket[]> {
    const params: Record<string, string> = { locationId: String(locationId), servedMinutes: String(servedMinutes) };
    if (station !== undefined && station !== null) params['station'] = station;
    return this.httpClient.get<KitchenTicket[]>(`${this.url}/kitchen`, { params });
  }

  setKitchenStatus(ticketId: number, statusId: number): Observable<unknown> {
    return this.httpClient.post(`${this.url}/kitchen/${ticketId}/status`, { statusId });
  }
}
