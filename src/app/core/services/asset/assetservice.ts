import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  Asset, AssetAccountOption, AssetCategory, AssetDepRun, AssetDepRunListItem, AssetDispose, AssetEmployeeOption,
  AssetListItem, AssetSave, AssetSearch, AssetSettings, AssetTransferSave
} from '../../../shared/interfaces/asset';

// Fixed assets. Rule errors are 400 { message }.
@Injectable({
  providedIn: 'root',
})
export class AssetService {
  private readonly http = inject(HttpClient);
  private readonly base = environment.baseUrl;

  // ---- Setup (changes return the whole list) ----
  categories(): Observable<AssetCategory[]> {
    return this.http.get<AssetCategory[]>(`${this.base}/api/assetsetup/categories`);
  }
  saveCategory(row: AssetCategory): Observable<AssetCategory[]> {
    return row.categoryId
      ? this.http.put<AssetCategory[]>(`${this.base}/api/assetsetup/categories/${row.categoryId}`, row)
      : this.http.post<AssetCategory[]>(`${this.base}/api/assetsetup/categories`, row);
  }
  deleteCategory(id: number): Observable<AssetCategory[]> {
    return this.http.delete<AssetCategory[]>(`${this.base}/api/assetsetup/categories/${id}`);
  }
  settings(): Observable<AssetSettings> {
    return this.http.get<AssetSettings>(`${this.base}/api/assetsetup/settings`);
  }
  saveSettings(s: AssetSettings): Observable<AssetSettings> {
    return this.http.put<AssetSettings>(`${this.base}/api/assetsetup/settings`, s);
  }
  setupAccountOptions(): Observable<AssetAccountOption[]> {
    return this.http.get<AssetAccountOption[]>(`${this.base}/api/assetsetup/account-options`);
  }

  // ---- The register ----
  search(filter: AssetSearch): Observable<AssetListItem[]> {
    return this.http.post<AssetListItem[]>(`${this.base}/api/assets/search`, filter);
  }
  get(id: number): Observable<Asset> {
    return this.http.get<Asset>(`${this.base}/api/assets/${id}`);
  }
  save(id: number, dto: AssetSave): Observable<Asset> {
    return id
      ? this.http.put<Asset>(`${this.base}/api/assets/${id}`, dto)
      : this.http.post<Asset>(`${this.base}/api/assets`, dto);
  }
  act(id: number, action: 'activate' | 'deactivate' | 'cancel'): Observable<Asset> {
    return this.http.post<Asset>(`${this.base}/api/assets/${id}/${action}`, {});
  }
  transfer(id: number, dto: AssetTransferSave): Observable<Asset> {
    return this.http.post<Asset>(`${this.base}/api/assets/${id}/transfer`, dto);
  }
  undoTransfer(transferId: number): Observable<Asset> {
    return this.http.delete<Asset>(`${this.base}/api/assets/transfers/${transferId}`);
  }
  dispose(id: number, dto: AssetDispose): Observable<Asset> {
    return this.http.post<Asset>(`${this.base}/api/assets/${id}/dispose`, dto);
  }
  employeeOptions(): Observable<AssetEmployeeOption[]> {
    return this.http.get<AssetEmployeeOption[]>(`${this.base}/api/assets/employee-options`);
  }
  accountOptions(): Observable<AssetAccountOption[]> {
    return this.http.get<AssetAccountOption[]>(`${this.base}/api/assets/account-options`);
  }

  // ---- Depreciation runs ----
  runs(year: number | null, statusId: number | null): Observable<AssetDepRunListItem[]> {
    let params = new HttpParams();
    if (year) params = params.set('year', year);
    if (statusId) params = params.set('statusId', statusId);
    return this.http.get<AssetDepRunListItem[]>(`${this.base}/api/assetdepreciation`, { params });
  }
  run(id: number): Observable<AssetDepRun> {
    return this.http.get<AssetDepRun>(`${this.base}/api/assetdepreciation/${id}`);
  }
  createRun(month: string, notes: string | null): Observable<AssetDepRun> {
    return this.http.post<AssetDepRun>(`${this.base}/api/assetdepreciation`, { month, notes });
  }
  saveRunNotes(id: number, notes: string | null): Observable<AssetDepRun> {
    return this.http.put<AssetDepRun>(`${this.base}/api/assetdepreciation/${id}`, { notes });
  }
  runAction(id: number, action: 'calculate' | 'post' | 'cancel' | 'reverse'): Observable<AssetDepRun> {
    return this.http.post<AssetDepRun>(`${this.base}/api/assetdepreciation/${id}/${action}`, {});
  }
}
