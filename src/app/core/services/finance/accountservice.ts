import { computed, inject, Injectable, signal } from '@angular/core';
import { map, Observable, tap } from 'rxjs';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { AccountDto } from '../../../shared/dto/account-dto';
import { IAccount } from '../../../shared/interfaces/iaccount';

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
  accountStatuses(): Observable<any[]> {
    return this.httpClient.get<any[]>(`${this.baseUrl}/accountStatus`);
  }

  hasTransactions(accountId: number): Observable<boolean> {
    return this.httpClient.get<boolean>(`${this.baseUrl}/${accountId}/hasTransactions`);
  }



}
