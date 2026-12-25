import { computed, inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { AccountDto } from '../../../shared/dto/account-dto';
import { IAccount } from '../../../shared/interfaces/iaccount';
import { AccountTypeItem } from '../../../shared/interfaces/account-type';

@Injectable({
  providedIn: 'root',
})
export class Accountservice {

  private readonly httpClient = inject(HttpClient);
  private baseUrl = `${environment.baseUrl}/api/accounts`;

  getAll(): Observable<IAccount[]> {
    return this.httpClient.get<IAccount[]>(this.baseUrl);
  }

  accountTreeViewGet(): Observable<IAccount[]> {
    return this.httpClient.get<IAccount[]>(`${this.baseUrl}/treeview`);
  }

  // The whole chart as an Excel file (tree order, with the level and the parent's code)
  exportExcel(lang: string): Observable<Blob> {
    return this.httpClient.get(`${this.baseUrl}/export`, { params: { lang }, responseType: 'blob' });
  }

  getById(id: number): Observable<IAccount> {
    return this.httpClient.get<IAccount>(`${this.baseUrl}/${id}`);
  }

  create(account: IAccount, userId: string): Observable<IAccount> {
    return this.httpClient.post<IAccount>(`${this.baseUrl}?userId=${userId}`, account);
  }

  update(id: number, account: IAccount, userId: string): Observable<IAccount> {
    return this.httpClient.put<IAccount>(`${this.baseUrl}/${id}?userId=${userId}`, account);
  }

  delete(id: number): Observable<void> {
    return this.httpClient.delete<void>(`${this.baseUrl}/${id}`);
  }

  accountTypes(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${this.baseUrl}/accountTypes`);
  }
  // Accounting > Settings > Account types: the list with their use, add / rename, delete an unused added type
  accountTypeList(): Observable<AccountTypeItem[]> {
    return this.httpClient.get<AccountTypeItem[]>(`${this.baseUrl}/accounttypes/list`);
  }
  saveAccountType(t: AccountTypeItem): Observable<AccountTypeItem> {
    return t.accountTypeId
      ? this.httpClient.put<AccountTypeItem>(`${this.baseUrl}/accounttypes/${t.accountTypeId}`, t)
      : this.httpClient.post<AccountTypeItem>(`${this.baseUrl}/accounttypes`, t);
  }
  deleteAccountType(id: number): Observable<unknown> {
    return this.httpClient.delete(`${this.baseUrl}/accounttypes/${id}`);
  }
  accountStatuses(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${this.baseUrl}/accountStatus`);
  }

  hasTransactions(accountId: number): Observable<boolean> {
    return this.httpClient.get<boolean>(`${this.baseUrl}/${accountId}/hasTransactions`);
  }



}
