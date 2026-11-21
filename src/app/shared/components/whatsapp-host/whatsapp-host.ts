import { Component, effect, inject, signal } from '@angular/core';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { WhatsAppService } from '../../../core/services/whatsapp/whatsapp-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { NoticeService } from '../../../core/services/notice/notice-service';

// The "Send on WhatsApp" dialog of every page (WhatsAppService.send): the customer's number (empty: the number
// on file) and the language of the message and PDF. A WhatsApp link opens in a new tab ready to send; with the
// WhatsApp Business API the server sends the PDF itself.
@Component({
  selector: 'app-whatsapp-host',
  imports: [TranslocoDirective],
  templateUrl: './whatsapp-host.html',
})
export class WhatsAppHost {
  protected readonly service = inject(WhatsAppService);
  private readonly language = inject(LanguageService);
  private readonly transloco = inject(TranslocoService);
  private readonly notice = inject(NoticeService);

  phone = signal('');
  lang = signal('en');
  busy = signal(false);

  constructor() {
    effect(() => {
      const r = this.service.request();
      if (!r) return;
      this.phone.set(r.phone ?? '');
      this.lang.set(this.language.current() === 'ar' ? 'ar' : 'en');
    });
  }

  close(): void {
    this.service.request.set(null);
  }

  send(): void {
    const r = this.service.request();
    if (!r || this.busy()) return;
    // A tab opened now, while the click lasts (else the browser blocks it); it goes to WhatsApp, or closes
    let tab: Window | null = null;
    try { tab = window.open('', '_blank'); } catch { tab = null; }
    this.busy.set(true);
    this.service.post(r.kind, r.id, this.phone().trim() || null, this.lang()).subscribe({
      next: (res) => {
        this.busy.set(false);
        if (res.method === 'LINK' && res.url) {
          if (tab) tab.location.href = res.url; else window.open(res.url, '_blank');
          this.notice.say(this.transloco.translate('whatsapp.opened'), 'info');
        } else {
          tab?.close();
          this.notice.say(this.transloco.translate('whatsapp.sent', { phone: '+' + res.phone }), 'success');
        }
        this.close();
      },
      error: (err) => {
        tab?.close();
        this.busy.set(false);
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}
