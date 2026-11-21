import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, shareReplay } from 'rxjs';
import { environment } from '../../environments/environment';
import { ReportFilters, ReportInfo, ReportResult } from '../../../shared/interfaces/report';
import { UserStateService } from '../auth/user-state-service';

// Reports (api/reports): the reports the user may run, and running one.
@Injectable({
  providedIn: 'root',
})
export class Reportservice {
  private readonly httpClient = inject(HttpClient);
  private readonly userState = inject(UserStateService);
  private readonly url = `${environment.baseUrl}/api/reports`;

  // Loaded once per signed-in user (it depends on their roles)
  private catalog$?: Observable<ReportInfo[]>;
  private catalogUserId?: string;

  getCatalog(): Observable<ReportInfo[]> {
    const userId = this.userState.currentUser()?.userId ?? '';
    if (!this.catalog$ || this.catalogUserId !== userId) {
      this.catalogUserId = userId;
      this.catalog$ = this.httpClient.get<ReportInfo[]>(this.url).pipe(shareReplay(1));
    }
    return this.catalog$;
  }

  run(key: string, filters: ReportFilters): Observable<ReportResult> {
    return this.httpClient.post<ReportResult>(`${this.url}/${encodeURIComponent(key)}/run`, filters);
  }
}
