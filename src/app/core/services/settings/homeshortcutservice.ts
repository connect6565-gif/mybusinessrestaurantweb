import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// The signed-in user's home page shortcuts (api/homeshortcuts): routes in order; null = the app's default set
@Injectable({
  providedIn: 'root',
})
export class HomeShortcutService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/homeshortcuts`;

  get(): Observable<{ routes: string[] | null }> {
    return this.http.get<{ routes: string[] | null }>(this.url);
  }

  save(routes: string[]): Observable<{ routes: string[] | null }> {
    return this.http.put<{ routes: string[] | null }>(this.url, { routes });
  }

  reset(): Observable<{ routes: string[] | null }> {
    return this.http.delete<{ routes: string[] | null }>(this.url);
  }
}
