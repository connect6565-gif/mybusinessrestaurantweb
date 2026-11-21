import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { AccountLevelItem } from '../../../shared/interfaces/account-level';

// Accounting > Account Levels (api/AccountLevels)
@Injectable({
  providedIn: 'root',
})
export class Accountlevelservice {
  private readonly httpClient = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/AccountLevels`;

  getAll(): Observable<AccountLevelItem[]> {
    return this.httpClient.get<AccountLevelItem[]>(this.url);
  }

  // Adds the next level at the end
  insert(levelName: string, codeLength: number): Observable<AccountLevelItem> {
    return this.httpClient.post<AccountLevelItem>(this.url, { levelName, codeLength });
  }

  // The code length is refused (400) once accounts use the level
  update(levelId: number, levelName: string, codeLength: number): Observable<AccountLevelItem> {
    return this.httpClient.put<AccountLevelItem>(`${this.url}/${levelId}`, { levelId, levelName, codeLength });
  }

  // Only the last level, when no account uses it
  delete(levelId: number): Observable<void> {
    return this.httpClient.delete<void>(`${this.url}/${levelId}`);
  }
}
