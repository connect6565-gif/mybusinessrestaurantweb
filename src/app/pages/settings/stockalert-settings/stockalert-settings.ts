import { AfterViewInit, Component, ElementRef, inject, input, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { STOCK_ALERT_TYPES, StockAlertService, StockAlertSettings, StockAlertType } from '../../../core/services/Inventory/stockalertservice';

// Two parts of the same saved settings (each part saves the whole row, the other part as loaded):
//   part="alerts"  Inventory > Inventory settings: the days before expiry a lot is flagged and the daily e-mail (who gets
//                  it, at what hour of the server's clock, which alerts, in which language).
//                  /inventory/settings#stock-alerts scrolls here (the Stock alerts page's settings button).
//   part="mail"    Administration > Settings: the mail server every e-mail goes through (stock alerts, sign-in alerts ...).
// The SMTP password is never shown again once saved.
@Component({
  selector: 'app-stockalert-settings',
  imports: [TranslocoDirective],
  templateUrl: './stockalert-settings.html',
})
export class StockAlertSettingsPanel implements OnInit, AfterViewInit {
  private readonly service = inject(StockAlertService);
  private readonly transloco = inject(TranslocoService);
  private readonly notice = inject(NoticeService);
  private readonly route = inject(ActivatedRoute);
  private readonly el = inject(ElementRef);
  readonly part = input<'alerts' | 'mail'>('alerts');

  readonly types = STOCK_ALERT_TYPES;
  readonly hours = Array.from({ length: 24 }, (_, h) => h);
  s = signal<StockAlertSettings>({
    expiryDays: 30, emailEnabled: false, emailTo: null, emailHour: 7, emailTypes: 'NEGATIVE,OUT,LOW,EXPIRED,EXPIRING', emailLanguage: 'en',
    lastSent: null, lastError: null, smtpHost: null, smtpPort: 587, smtpUser: null, hasPassword: false, smtpSsl: true, smtpFrom: null, smtpFromName: null,
  });
  password = signal('');
  testTo = signal('');
  busy = signal(false);

  ngOnInit(): void {
    this.service.settings().subscribe({ next: (s) => this.s.set(s), error: () => {} });
  }

  ngAfterViewInit(): void {
    if (this.route.snapshot.fragment === 'stock-alerts')
      setTimeout(() => this.el.nativeElement.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300);
  }

  set(change: Partial<StockAlertSettings>): void {
    this.s.update(x => ({ ...x, ...change }));
  }

  hasType(type: StockAlertType): boolean {
    return this.s().emailTypes.split(',').includes(type);
  }

  toggleType(type: StockAlertType, on: boolean): void {
    const list = this.types.filter(x => x === type ? on : this.hasType(x));
    this.set({ emailTypes: list.join(',') });
  }

  save(): void {
    const s = this.s();
    if (this.part() === 'alerts') {
      if (!Number.isInteger(+s.expiryDays) || +s.expiryDays < 0) {
        this.notice.say(this.transloco.translate('stockAlerts.settings.expiryDaysInvalid'), 'warning');
        return;
      }
      if (s.emailEnabled && (!s.emailTo?.trim() || !s.emailTypes)) {
        this.notice.say(this.transloco.translate('stockAlerts.settings.emailRequired'), 'warning');
        return;
      }
      if (s.emailEnabled && (!s.smtpHost?.trim() || !s.smtpFrom?.trim())) {
        this.notice.say(this.transloco.translate('stockAlerts.settings.noMailServer'), 'warning');
        return;
      }
    } else if (!Number.isInteger(+s.smtpPort) || +s.smtpPort < 1 || +s.smtpPort > 65535) {
      this.notice.say(this.transloco.translate('stockAlerts.settings.smtpPortInvalid'), 'warning');
      return;
    }
    this.busy.set(true);
    this.service.saveSettings({ ...s, expiryDays: +s.expiryDays, smtpPort: +s.smtpPort, emailHour: +s.emailHour, smtpPassword: this.password() || null }).subscribe({
      next: (r) => { this.busy.set(false); this.s.set(r); this.password.set(''); this.notice.say(this.transloco.translate(this.part() === 'mail' ? 'settings.mail.saved' : 'stockAlerts.settings.saved'), 'success'); },
      error: (err) => { this.busy.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  clearPassword(): void {
    this.set({ hasPassword: false, clearPassword: true });
  }

  // Both go through the settings as saved (save first)
  test(): void {
    this.busy.set(true);
    this.service.testEmail(this.testTo().trim() || null).subscribe({
      next: (r) => { this.busy.set(false); this.notice.say(this.transloco.translate('stockAlerts.settings.testSent', { to: r.to.join(', ') }), 'success'); },
      error: (err) => { this.busy.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  sendNow(): void {
    this.busy.set(true);
    this.service.sendNow().subscribe({
      next: (r) => { this.busy.set(false); this.notice.say(this.transloco.translate('stockAlerts.settings.digestSent', { to: r.to.join(', ') }), 'success'); },
      error: (err) => { this.busy.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }
}
