import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { FinancialYear } from './financialperiodservice';

// An equity account that can take the result of the year (retained earnings)
export interface ClosingAccount {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  isChosen: boolean;
}

// A revenue / expense account (and cost center) the closing brings to zero; balance = debit - credit
export interface YearClosingLine {
  accountId: number;
  accountCode: string | null;
  accountNameEn: string | null;
  accountNameAr: string | null;
  accountNatureId: number | null;
  costCenterId: number | null;
  costCenterNameEn: string | null;
  costCenterNameAr: string | null;
  balance: number;
}

// What stops the closing (a warning is only told); texts: periods.closing.problems.<code>
export interface YearClosingProblem {
  code: string;
  detail: string | null;
  number: number | null;
  isWarning: boolean;
}

export interface YearClosingPreview {
  year: FinancialYear;
  account: ClosingAccount | null;
  lines: YearClosingLine[];
  problems: YearClosingProblem[];
  net: number;               // + profit, - loss
  canClose: boolean;
}

// Year-end closing (api/yearclosing): needs the financial periods and the journal vouchers permissions
@Injectable({ providedIn: 'root' })
export class YearClosingService {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/yearclosing`;

  preview(yearId: number): Observable<YearClosingPreview> {
    return this.httpClient.get<YearClosingPreview>(`${this.url}/${yearId}`);
  }

  close(yearId: number, expectedNet: number): Observable<{ voucherId: number | null; voucherCode: string | null; net: number }> {
    return this.httpClient.post<{ voucherId: number | null; voucherCode: string | null; net: number }>(`${this.url}/${yearId}/close`, { expectedNet });
  }

  reopen(yearId: number): Observable<unknown> {
    return this.httpClient.post(`${this.url}/${yearId}/reopen`, {});
  }

  accounts(): Observable<ClosingAccount[]> {
    return this.httpClient.get<ClosingAccount[]>(`${this.url}/account`);
  }

  saveAccount(accountId: number): Observable<ClosingAccount[]> {
    return this.httpClient.put<ClosingAccount[]>(`${this.url}/account`, { accountId });
  }
}
