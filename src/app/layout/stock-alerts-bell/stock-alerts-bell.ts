import { Component, computed, DestroyRef, effect, ElementRef, HostListener, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { Permission } from '../../core/security/permissions';
import { STOCK_ALERT_TYPES, StockAlertService, StockAlertSummary, StockAlertType } from '../../core/services/Inventory/stockalertservice';

// The navbar bell: the number of stock alerts at the user's locations (overstock not counted in the badge), with
// the count of each kind; a kind opens Inventory > Stock alerts on it. Only for users with the stockalerts
// permission; refreshed every 5 minutes and when the menu opens.
@Component({
  selector: 'app-stock-alerts-bell',
  imports: [RouterLink, TranslocoDirective],
  template: `
<ng-container *transloco="let t">
@if (allowed()) {
<div class="relative">
    <button type="button" (click)="toggle()" [title]="t('stockAlerts.title')"
        class="relative w-9! h-9! min-h-0! p-0! flex items-center justify-center rounded-[9px]! text-[15px]! text-slate-300 hover:text-white hover:bg-white/10 transition-colors focus:outline-none"
        [class.text-amber-300]="open()" [class.bg-white/10]="open()">
        <i class="fa-solid fa-bell"></i>
        @if (badge() > 0) {
        <span class="absolute -top-1 -end-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold text-white flex items-center justify-center ring-2 ring-slate-900"
            [class.bg-red-600]="urgent()" [class.bg-amber-500]="!urgent()">{{ badge() > 99 ? '99+' : badge() }}</span>
        }
    </button>
    @if (open()) {
    <div class="absolute end-0 mt-2.5 w-64 bg-white rounded-xl shadow-2xl ring-1 ring-slate-900/5 overflow-hidden z-50">
        <div class="px-4 pt-3 pb-1 text-xs text-gray-400 uppercase font-bold">{{ t('stockAlerts.title') }}</div>
        @for (s of rows(); track s.alertType) {
        <a routerLink="/stockalerts" [queryParams]="{ type: s.alertType }" (click)="open.set(false)"
            class="flex items-center justify-between px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">
            <span>{{ t('stockAlerts.types.' + s.alertType) }}</span>
            <span class="font-bold" [class.text-red-600]="s.severity <= 3" [class.text-amber-600]="s.severity > 3 && s.severity < 6" [class.text-blue-600]="s.severity === 6">{{ s.alerts }}</span>
        </a>
        } @empty {
        <div class="px-4 py-3 text-sm text-gray-400"><i class="fa-solid fa-circle-check text-emerald-500 me-1"></i>{{ t('stockAlerts.none') }}</div>
        }
        <a routerLink="/stockalerts" (click)="open.set(false)" class="block px-4 py-2 border-t text-sm text-green-700 font-semibold hover:bg-gray-50">{{ t('stockAlerts.openPage') }}</a>
    </div>
    }
</div>
}
</ng-container>`,
})
export class StockAlertsBell {
  private readonly service = inject(StockAlertService);
  private readonly userState = inject(UserStateService);
  private readonly el = inject(ElementRef);
  private static readonly Every = 5 * 60 * 1000;

  readonly allowed = computed(() => this.userState.isLoggedIn() && this.userState.hasPermission(Permission.StockAlerts));
  readonly open = signal(false);
  private readonly summary = signal<StockAlertSummary[]>([]);

  readonly rows = computed(() => [...this.summary()].sort((a, b) =>
    STOCK_ALERT_TYPES.indexOf(a.alertType) - STOCK_ALERT_TYPES.indexOf(b.alertType)));
  readonly badge = computed(() => this.summary().filter(s => s.alertType !== 'OVER').reduce((n, s) => n + s.alerts, 0));
  // Negative, out of stock or expired: red; else amber
  readonly urgent = computed(() => this.summary().some(s => (['NEGATIVE', 'OUT', 'EXPIRED'] as StockAlertType[]).includes(s.alertType)));

  constructor() {
    let timer: ReturnType<typeof setInterval> | null = null;
    effect(() => {
      if (timer) { clearInterval(timer); timer = null; }
      if (!this.allowed()) { this.summary.set([]); return; }
      this.refresh();
      timer = setInterval(() => this.refresh(), StockAlertsBell.Every);
    });
    inject(DestroyRef).onDestroy(() => { if (timer) clearInterval(timer); });
  }

  toggle(): void {
    this.open.update(v => !v);
    if (this.open()) this.refresh();
  }

  private refresh(): void {
    this.service.summary().subscribe({ next: (s) => this.summary.set(s), error: () => {} });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (this.open() && !this.el.nativeElement.contains(event.target)) this.open.set(false);
  }
}
