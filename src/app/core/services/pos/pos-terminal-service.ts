import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// A POS terminal (till) of a location, with its receipt settings and the PC / device linked to it
export interface PosTerminal {
  terminalId: number;
  code: string;
  nameEn: string | null;
  nameAr: string | null;
  name?: string | null;
  locationId: number;
  locationName?: string | null;
  isActive: boolean;
  receiptHeader: string | null;
  receiptFooter: string | null;
  paperWidthMm: number;              // 58 / 80
  defaultCustomerId: number | null;
  defaultCustomerName?: string | null;
  printerName: string | null;        // the Windows POS prints straight to it
  autoPrint: boolean;
  notes: string | null;
  isVirtual?: boolean;               // the web POS terminal of the location (no device)
  deviceId?: number | null;
  platform?: string | null;          // WEB / WINDOWS / ANDROID
  deviceName?: string | null;
  userAgent?: string | null;
  registeredAt?: string | null;
  registeredByName?: string | null;
  lastSeenAt?: string | null;
  lastSeenByName?: string | null;
  isUsed?: boolean;
  openSales?: number;
}

// The terminal the POS sells as: the web POS terminal of the location (api/posterminals/web)
export interface PosTerminalOfPc {
  deviceId: number;
  terminalId: number;
  code: string;
  name: string | null;
  locationId: number;
  locationName: string | null;
  receiptHeader: string | null;
  receiptFooter: string | null;
  paperWidthMm: number;
  defaultCustomerId: number | null;
  defaultCustomerName: string | null;
  autoPrint: boolean;
  canSell: boolean;
  isActive: boolean;
  isVirtual?: boolean;
}

// checking: asking the API; ok: the POS can sell; inactive: the web POS is turned off at the location
export type PosTerminalState = 'unknown' | 'checking' | 'ok' | 'none' | 'unlinked' | 'inactive' | 'error';

// The POS terminal the browser POS sells as: the web POS terminal of the chosen location (one per location, made by
// the API when first needed). Nothing is kept in the browser: any PC of a user assigned to the location can sell.
// Real terminals (a device registered as each) are for the Flutter POS; they are managed on the POS terminals page.
@Injectable({
  providedIn: 'root',
})
export class PosTerminalService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/posterminals`;
  readonly terminal = signal<PosTerminalOfPc | null>(null);
  readonly state = signal<PosTerminalState>('unknown');
  readonly lastCode = signal<string | null>(null);   // the web terminal that is turned off
  readonly locationName = signal<string | null>(null);
  private asked = 0;

  constructor() {
    // The key an older version kept for a PC registered as a terminal: no longer used
    try { localStorage.removeItem('mb.posTerminalKey'); } catch { /* storage blocked */ }
  }

  // The web POS terminal of the location (asked each time the POS opens or its location changes: a manager may
  // have turned it off). No location yet: nothing to check.
  check(locationId: number | null): void {
    const ask = ++this.asked;
    if (!locationId) {
      this.terminal.set(null);
      this.state.set('ok');
      return;
    }
    if (this.terminal()?.locationId !== locationId) this.terminal.set(null);
    this.state.set('checking');
    this.http.get<PosTerminalOfPc>(`${this.url}/web`, { params: { locationId: String(locationId) } }).subscribe({
      next: (t) => {
        if (ask !== this.asked) return;
        this.terminal.set(t);
        this.lastCode.set(t.code);
        this.locationName.set(t.locationName);
        this.state.set(t.isActive ? 'ok' : 'inactive');
      },
      error: () => {
        if (ask !== this.asked) return;
        this.terminal.set(null);
        this.state.set('error');
      }
    });
  }

  // ---- Administration ----
  list(locationId?: number | null): Observable<PosTerminal[]> {
    const params: Record<string, string> = {};
    if (locationId) params['locationId'] = String(locationId);
    return this.http.get<PosTerminal[]>(this.url, { params });
  }
  save(t: PosTerminal): Observable<PosTerminal> {
    return t.terminalId ? this.http.put<PosTerminal>(`${this.url}/${t.terminalId}`, t) : this.http.post<PosTerminal>(this.url, t);
  }
  delete(id: number): Observable<unknown> {
    return this.http.delete(`${this.url}/${id}`);
  }
  unlink(id: number): Observable<unknown> {
    return this.http.post(`${this.url}/${id}/unlink`, {});
  }
}
