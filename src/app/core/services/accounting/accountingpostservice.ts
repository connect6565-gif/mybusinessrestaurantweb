import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AcctPendingFilter, AcctPendingItem, AcctPostItem, AcctPostResult } from '../../../shared/interfaces/accounting-integration';

// Inventory > Accounting Post (api/accountingpost)
@Injectable({
  providedIn: 'root',
})
export class Accountingpostservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/accountingpost`;

  // Posted documents and POS sales not yet in accounting, with the reason when one cannot be posted
  pending(filter: AcctPendingFilter): Observable<AcctPendingItem[]> {
    return this.httpClient.post<AcctPendingItem[]>(`${this.url}/pending`, filter);
  }

  // One voucher per transaction; the result says what happened to each
  post(items: AcctPostItem[]): Observable<AcctPostResult[]> {
    return this.httpClient.post<AcctPostResult[]>(`${this.url}/post`, { items });
  }
}
