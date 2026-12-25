import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export interface StatementAccount {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  accountNatureId?: number | null;     // in the options only
}

// A group of accounts the financial statements use; isDefault: never saved, the accounts are a suggestion by name
export interface StatementGroup {
  section: 'Cash' | 'CostOfSales' | 'Depreciation' | 'Investing' | 'Financing';
  isDefault: boolean;
  accounts: StatementAccount[];
}

// Accounting > Settings > Financial statements (api/statementaccounts)
@Injectable({ providedIn: 'root' })
export class StatementAccountService {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/statementaccounts`;

  list(): Observable<StatementGroup[]> {
    return this.httpClient.get<StatementGroup[]>(this.url);
  }

  // The accounts to choose from, headings included
  options(): Observable<StatementAccount[]> {
    return this.httpClient.get<StatementAccount[]>(`${this.url}/options`);
  }

  save(section: string, accountIds: number[]): Observable<StatementGroup[]> {
    return this.httpClient.put<StatementGroup[]>(`${this.url}/${section}`, { accountIds });
  }

  useSuggestion(section: string): Observable<StatementGroup[]> {
    return this.httpClient.put<StatementGroup[]>(`${this.url}/${section}`, { useSuggestion: true });
  }
}
