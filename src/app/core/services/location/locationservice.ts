import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { ILocation } from '../../../shared/interfaces/location';
import { environment } from '../../environments/environment';
import { AccountOption, LocationAccount } from '../../../shared/interfaces/accounting-integration';

@Injectable({ providedIn: 'root' })
export class LocationService {
  private readonly httpClient = inject(HttpClient);
  private readonly baseUrl = `${environment.baseUrl}/api/locations`;

  // Every location. The lists show a location with its parents on one row ("Kuwait › Salmiya", as categories),
  // in tree order; transactions are made at the last-level ones (leafLocations).
  getAll(): Observable<ILocation[]> {
    return this.httpClient.get<ILocation[]>(this.baseUrl).pipe(map(withPaths));
  }

  // Locations the signed-in user may work with: their assigned locations and all
  // sub-locations (every location for an Admin). Use this for document / stock dropdowns.
  getAssigned(): Observable<ILocation[]> {
    return this.httpClient.get<ILocation[]>(`${this.baseUrl}/assigned`).pipe(map(withPaths));
  }

  locationsTreeViewGet(): Observable<ILocation[]> {
    return this.httpClient.get<ILocation[]>(`${this.baseUrl}/treeview`);
  }

  getById(id: number): Observable<ILocation> {
    return this.httpClient.get<ILocation>(`${this.baseUrl}/${id}`);
  }

  create(location: ILocation): Observable<ILocation> {
    return this.httpClient.post<ILocation>(this.baseUrl, location);
  }

  update(id: number, location: ILocation): Observable<ILocation> {
    return this.httpClient.put<ILocation>(`${this.baseUrl}/${id}`, location);
  }

  delete(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${this.baseUrl}/${id}`);
  }

  LocationTypes(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${this.baseUrl}/locationTypes`);
  }
  LocationStatuses(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${this.baseUrl}/locationStatus`);
  }

  hasTransactions(locationId: number): Observable<boolean> {
    return this.httpClient.get<boolean>(`${this.baseUrl}/${locationId}/hasTransactions`);
  }

  // ---- Accounts of a location, used when posting to accounting (needs the locations permission) ----

  // Every role with the location's own account and the one it really uses (own, else a parent's)
  getAccounts(locationId: number): Observable<LocationAccount[]> {
    return this.httpClient.get<LocationAccount[]>(`${this.baseUrl}/${locationId}/accounts`);
  }

  // accountId null = no own account (the parent's is used); returns the updated list
  saveAccounts(locationId: number, accounts: { roleKey: string; accountId: number | null }[]): Observable<LocationAccount[]> {
    return this.httpClient.put<LocationAccount[]>(`${this.baseUrl}/${locationId}/accounts`, { accounts });
  }

  // Accounts that can be chosen: active posting accounts
  getAccountOptions(): Observable<AccountOption[]> {
    return this.httpClient.get<AccountOption[]>(`${this.baseUrl}/accounts/options`);
  }
}

// The name shown is the path ("Kuwait › Salmiya"); sorted by it, so a parent's sub-locations come together
function withPaths(list: ILocation[] | null): ILocation[] {
  return (list ?? [])
    .map(l => ({ ...l, locationName: l.pathName || l.locationName }))
    .sort((a, b) => (a.locationName ?? '').localeCompare(b.locationName ?? ''));
}
