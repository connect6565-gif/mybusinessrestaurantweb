import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { environment } from '../../environments/environment';

// The subscription of this installation (api/license). The API allows only the licensed modules' pages (the user's
// permissions already leave the others out); this is for the License page and the back office's banner.
//   none / invalid / otherinstallation / expired: only the core works   expiring: 30 days or less left
//   grace: past the end date, the modules still work daysLeft more days
export type LicenseStatusKey = 'none' | 'invalid' | 'otherinstallation' | 'active' | 'expiring' | 'grace' | 'expired';

export interface LicenseLimit {
  max: number | null;     // null: no limit
  used: number | null;
}

export interface LicenseInfo {
  status: LicenseStatusKey;
  installationId: string;
  licenseId: string | null;
  client: string | null;
  issued: string | null;
  expires: string | null;          // the last valid day; null: never expires
  graceDays: number | null;
  daysLeft: number | null;
  modules: string[];               // working now
  licensedModules: string[];       // in the key (also when it has expired)
  allModules: string[];
  limits: { users: LicenseLimit; locations: LicenseLimit; posTerminals: LicenseLimit };
}

@Injectable({
  providedIn: 'root',
})
export class LicenseService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/license`;

  readonly info = signal<LicenseInfo | null>(null);

  refresh(): void {
    this.get().subscribe({ error: () => { } });
  }

  get(): Observable<LicenseInfo> {
    return this.http.get<LicenseInfo>(this.url).pipe(tap(i => this.info.set(i)));
  }

  activate(key: string): Observable<LicenseInfo> {
    return this.http.post<LicenseInfo>(this.url, { key }).pipe(tap(i => this.info.set(i)));
  }
}
