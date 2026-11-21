import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  StockCountCommitteeSave, StockCountDevice, StockCountDeviceAdd, StockCountDeviceSave, StockCountEntry, StockCountEntryIn, StockCountEntryResult,
  StockCountListItem, StockCountPendingDoc, StockCountReviewLine, StockCountSearch, StockCountSession, StockCountSessionSave, StockCountUser,
  StockCountZoneSave
} from '../../../shared/interfaces/stock-count';

// Inventory > Stocktaking (api/stockcount). Changes return the session as it is now. Rule errors: 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class Stockcountservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/stockcount`;

  users(): Observable<StockCountUser[]> {
    return this.httpClient.get<StockCountUser[]>(`${this.url}/users`);
  }

  search(dto: StockCountSearch): Observable<StockCountListItem[]> {
    return this.httpClient.post<StockCountListItem[]>(`${this.url}/search`, dto);
  }

  get(id: number): Observable<StockCountSession> {
    return this.httpClient.get<StockCountSession>(`${this.url}/${id}`);
  }

  create(dto: StockCountSessionSave): Observable<StockCountSession> {
    return this.httpClient.post<StockCountSession>(this.url, dto);
  }

  update(id: number, dto: StockCountSessionSave): Observable<StockCountSession> {
    return this.httpClient.put<StockCountSession>(`${this.url}/${id}`, dto);
  }

  // open (counting starts), close (counting finished), snapshot (the stock of the stocktaking date), reopen, cancel,
  // approve (posts the differences)
  action(id: number, action: 'open' | 'close' | 'snapshot' | 'reopen' | 'cancel' | 'approve'): Observable<StockCountSession> {
    return this.httpClient.post<StockCountSession>(`${this.url}/${id}/${action}`, {});
  }

  // The documents dated on or before the stocktaking date still to post or cancel before the snapshot
  pending(id: number): Observable<StockCountPendingDoc[]> {
    return this.httpClient.get<StockCountPendingDoc[]>(`${this.url}/${id}/pending`);
  }

  addCommittee(id: number, dto: StockCountCommitteeSave): Observable<StockCountSession> {
    return this.httpClient.post<StockCountSession>(`${this.url}/${id}/committees`, dto);
  }

  updateCommittee(committeeId: number, dto: StockCountCommitteeSave): Observable<StockCountSession> {
    return this.httpClient.put<StockCountSession>(`${this.url}/committees/${committeeId}`, dto);
  }

  deleteCommittee(committeeId: number): Observable<StockCountSession> {
    return this.httpClient.delete<StockCountSession>(`${this.url}/committees/${committeeId}`);
  }

  // All the counts of a committee removed for good (a new count; its numbers start at 1 again)
  resetCommittee(committeeId: number): Observable<{ removed: number; session: StockCountSession }> {
    return this.httpClient.post<{ removed: number; session: StockCountSession }>(`${this.url}/committees/${committeeId}/reset`, {});
  }

  addZone(id: number, dto: StockCountZoneSave): Observable<StockCountSession> {
    return this.httpClient.post<StockCountSession>(`${this.url}/${id}/zones`, dto);
  }

  updateZone(zoneId: number, dto: StockCountZoneSave): Observable<StockCountSession> {
    return this.httpClient.put<StockCountSession>(`${this.url}/zones/${zoneId}`, dto);
  }

  deleteZone(zoneId: number): Observable<StockCountSession> {
    return this.httpClient.delete<StockCountSession>(`${this.url}/zones/${zoneId}`);
  }

  setZoneClosed(zoneId: number, closed: boolean): Observable<StockCountSession> {
    return this.httpClient.post<StockCountSession>(`${this.url}/zones/${zoneId}/${closed ? 'close' : 'open'}`, {});
  }

  entries(id: number, filter: { productId?: number | null; zoneId?: number | null; committeeId?: number | null } = {}): Observable<StockCountEntry[]> {
    const params: Record<string, string> = {};
    if (filter.productId) params['productId'] = String(filter.productId);
    if (filter.zoneId) params['zoneId'] = String(filter.zoneId);
    if (filter.committeeId) params['committeeId'] = String(filter.committeeId);
    return this.httpClient.get<StockCountEntry[]>(`${this.url}/${id}/entries`, { params });
  }

  // ---- Counts from Excel: the template, and the rows of a file (the page sends them with addEntries) ----
  importTemplate(lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.url}/import/template`, { params: { lang }, responseType: 'blob' });
  }

  importRead(file: File): Observable<{ rows: string[][] }> {
    const form = new FormData();
    form.append('file', file, file.name);
    return this.httpClient.post<{ rows: string[][] }>(`${this.url}/import/read`, form);
  }

  // committeeId: the committee the counts are typed for (their zone's committee wins); deviceId: the PDA they were
  // made on - both required
  addEntries(id: number, entries: StockCountEntryIn[], committeeId?: number | null, deviceId?: number | null): Observable<StockCountEntryResult[]> {
    const params: Record<string, string> = {};
    if (committeeId) params['committeeId'] = String(committeeId);
    if (deviceId) params['deviceId'] = String(deviceId);
    return this.httpClient.post<StockCountEntryResult[]>(`${this.url}/${id}/entries`, entries, { params });
  }

  deleteEntry(entryId: number): Observable<{ sessionId: number; deleted: number }> {
    return this.httpClient.delete<{ sessionId: number; deleted: number }>(`${this.url}/entries/${entryId}`);
  }

  // The counts selected (or all of the list) at once
  deleteEntries(id: number, entryIds: number[]): Observable<{ sessionId: number; deleted: number }> {
    return this.httpClient.post<{ sessionId: number; deleted: number }>(`${this.url}/${id}/entries/delete`, { entryIds });
  }

  // The count corrected in place
  editEntry(entryId: number, entry: { unitId: number; quantity: number; zoneId: number | null }): Observable<{ sessionId: number; entryId: number | null }> {
    return this.httpClient.put<{ sessionId: number; entryId: number | null }>(`${this.url}/entries/${entryId}`, entry);
  }

  review(id: number): Observable<StockCountReviewLine[]> {
    return this.httpClient.get<StockCountReviewLine[]>(`${this.url}/${id}/review`);
  }

  devices(): Observable<StockCountDevice[]> {
    return this.httpClient.get<StockCountDevice[]>(`${this.url}/devices`);
  }

  addDevice(dto: StockCountDeviceAdd): Observable<StockCountDevice[]> {
    return this.httpClient.post<StockCountDevice[]>(`${this.url}/devices`, dto);
  }

  saveDevice(deviceId: number, dto: StockCountDeviceSave): Observable<StockCountDevice[]> {
    return this.httpClient.put<StockCountDevice[]>(`${this.url}/devices/${deviceId}`, dto);
  }

  deleteDevice(deviceId: number): Observable<StockCountDevice[]> {
    return this.httpClient.delete<StockCountDevice[]>(`${this.url}/devices/${deviceId}`);
  }
}
