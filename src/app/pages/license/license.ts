import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LicenseInfo, LicenseLimit, LicenseService } from '../../core/services/license/licenseservice';
import { NoticeService } from '../../core/services/notice/notice-service';
import { UserStateService } from '../../core/services/auth/user-state-service';

// Administration > License: the subscription of this installation (the modules, the end date, the limits) and
// activating a new license key. The installation ID is what the vendor issues the key for.
@Component({
  selector: 'app-license',
  imports: [TranslocoDirective, FormsModule, DatePipe],
  templateUrl: './license.html',
})
export class LicensePage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly license = inject(LicenseService);
  private readonly transloco = inject(TranslocoService);
  private readonly userState = inject(UserStateService);

  readonly info = this.license.info;
  readonly loading = signal(true);
  readonly saving = signal(false);
  key = '';

  // Working (green), in the key but not working now (amber: expired / other installation), not subscribed (grey)
  readonly modules = computed(() => {
    const i = this.info();
    if (!i) return [];
    return i.allModules.map(m => ({
      key: m,
      state: i.modules.includes(m) ? 'on' : i.licensedModules.includes(m) ? 'stopped' : 'off',
    }));
  });

  readonly tone = computed(() => {
    switch (this.info()?.status) {
      case 'active': return 'green';
      case 'expiring': case 'grace': return 'amber';
      default: return 'red';
    }
  });

  ngOnInit(): void {
    this.license.get().subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }

  limitText(l: LicenseLimit): string {
    const max = l.max == null ? this.transloco.translate('license.noLimit') : String(l.max);
    return `${l.used ?? '—'} / ${max}`;
  }

  overLimit(l: LicenseLimit): boolean {
    return l.max != null && l.used != null && l.used >= l.max;
  }

  // The clipboard API needs https (or localhost); a server opened by http://IP copies through a hidden text box
  async copyId(i: LicenseInfo): Promise<void> {
    const id = i.installationId;
    if (!id) return;
    let copied = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(id);
        copied = true;
      }
    } catch { /* the fallback below */ }
    if (!copied) {
      const box = document.createElement('textarea');
      box.value = id;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.appendChild(box);
      box.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      document.body.removeChild(box);
    }
    // Not copied: shown so it can be copied by hand
    if (copied) this.notice.say(this.transloco.translate('license.copied'), 'success');
    else this.notice.say(id, 'info');
  }

  activate(): void {
    const key = this.key.trim();
    if (!key) {
      this.notice.say(this.transloco.translate('license.pasteKey'), 'warning');
      return;
    }
    this.saving.set(true);
    this.license.activate(key).subscribe({
      next: () => {
        this.saving.set(false);
        this.key = '';
        this.notice.say(this.transloco.translate('license.activated'), 'success');
        this.userState.refreshSession().subscribe();   // the menu follows the new modules (the profile's permissions)
      },
      error: (err) => {
        this.saving.set(false);
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}
