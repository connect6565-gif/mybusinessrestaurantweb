import { Component, inject, OnInit, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { WhatsAppService, WhatsAppSettings } from '../../../core/services/whatsapp/whatsapp-service';
import { NoticeService } from '../../../core/services/notice/notice-service';

// Settings > WhatsApp: how receipts are sent. A WhatsApp link (free: WhatsApp opens with the message and a
// link to the PDF; the cashier presses Send) or the WhatsApp Business API (the server sends the PDF itself:
// Meta business number, access token, approved template). The token is never shown again once saved.
@Component({
  selector: 'app-whatsapp-settings',
  imports: [TranslocoDirective],
  templateUrl: './whatsapp-settings.html',
})
export class WhatsAppSettingsPanel implements OnInit {
  private readonly service = inject(WhatsAppService);
  private readonly transloco = inject(TranslocoService);
  private readonly notice = inject(NoticeService);

  s = signal<WhatsAppSettings>({ mode: 'LINK', phoneNumberId: null, hasToken: false, template: null, templateLanguage: 'en', countryCode: null, publicApiUrl: null });
  token = signal('');
  testPhone = signal('');
  busy = signal(false);
  // The template's values as Meta writes them (kept out of the i18n text, where {{ }} is a parameter)
  readonly placeholders = { one: '{{1}}', two: '{{2}}' };

  ngOnInit(): void {
    this.service.settings().subscribe({ next: (s) => this.s.set(s), error: () => {} });
  }

  set(change: Partial<WhatsAppSettings>): void {
    this.s.update(x => ({ ...x, ...change }));
  }

  save(): void {
    const s = this.s();
    if (s.mode === 'API' && (!s.phoneNumberId?.trim() || !s.template?.trim() || (!s.hasToken && !this.token().trim()))) {
      this.notice.say(this.transloco.translate('whatsapp.settings.apiRequired'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.saveSettings({ ...s, accessToken: this.token().trim() || null }).subscribe({
      next: (r) => { this.busy.set(false); this.s.set(r); this.token.set(''); this.notice.say(this.transloco.translate('whatsapp.settings.saved'), 'success'); },
      error: (err) => { this.busy.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  clearToken(): void {
    this.set({ hasToken: false, clearToken: true });
  }

  test(): void {
    if (!this.testPhone().trim()) {
      this.notice.say(this.transloco.translate('whatsapp.settings.testPhoneRequired'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.test(this.testPhone().trim()).subscribe({
      next: (r) => { this.busy.set(false); this.notice.say(this.transloco.translate('whatsapp.settings.testSent', { phone: '+' + r.phone }), 'success'); },
      error: (err) => { this.busy.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }
}
