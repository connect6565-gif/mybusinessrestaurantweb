import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

export type WhatsAppDocKind = 'ORDER' | 'INVOICE' | 'RETURN';

export interface WhatsAppSettings {
  mode: 'LINK' | 'API';
  phoneNumberId: string | null;
  hasToken: boolean;
  accessToken?: string | null;     // only when saving a new one
  clearToken?: boolean;
  template: string | null;
  templateLanguage: string | null;
  countryCode: string | null;
  publicApiUrl: string | null;
}

export interface WhatsAppSendResult {
  method: 'LINK' | 'API';
  url: string | null;              // LINK: wa.me with the message
  receiptUrl: string | null;
  phone: string;
  message: string | null;
}

// What the send dialog is asked to send
export interface WhatsAppRequest {
  kind: WhatsAppDocKind;
  id: number;
  code?: string | null;            // shown in the dialog: POS-123, SIN0000004 ...
  phone?: string | null;           // the customer's number when the page knows it
}

// Receipts on WhatsApp (api/whatsapp). send() opens the dialog (shared/components/whatsapp-host in app.html):
// the number, then either WhatsApp opens with the message and the PDF link (Settings > WhatsApp: link) or the
// server sends the PDF itself (WhatsApp Business API).
@Injectable({
  providedIn: 'root',
})
export class WhatsAppService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.baseUrl}/api/whatsapp`;

  readonly request = signal<WhatsAppRequest | null>(null);

  send(request: WhatsAppRequest): void {
    this.request.set(request);
  }

  post(kind: WhatsAppDocKind, id: number, phone: string | null, lang: string): Observable<WhatsAppSendResult> {
    return this.http.post<WhatsAppSendResult>(`${this.url}/send`, { kind, id, phone, lang });
  }

  settings(): Observable<WhatsAppSettings> {
    return this.http.get<WhatsAppSettings>(`${this.url}/settings`);
  }

  saveSettings(s: WhatsAppSettings): Observable<WhatsAppSettings> {
    return this.http.put<WhatsAppSettings>(`${this.url}/settings`, s);
  }

  test(phone: string): Observable<{ message: string; phone: string }> {
    return this.http.post<{ message: string; phone: string }>(`${this.url}/test`, { phone });
  }
}
