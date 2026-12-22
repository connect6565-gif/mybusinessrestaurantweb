import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { LicenseService } from '../../core/services/license/licenseservice';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { CompanyStateService } from '../../core/services/company/company-state-service';
import { Permission } from '../../core/security/permissions';
import { Dashboard, DashboardService } from '../../core/services/dashboard/dashboardservice';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { HomeShortcutService } from '../../core/services/settings/homeshortcutservice';
import { NoticeService } from '../../core/services/notice/notice-service';
import { TranslocoService } from '@jsverse/transloco';
import { DEFAULT_SHORTCUTS, SHORTCUT_PAGES, ShortcutPage } from './shortcut-catalogue';


// The back office's first page after sign-in: one row of small shortcuts under the navbar - each user chooses
// them (Customize: add, remove, order; saved on the server, api/homeshortcuts; never chosen = the default set;
// only the pages the user may open show) - and the dashboard: sales today / this month, returns, online orders to deliver,
// receivables, stock and open purchase orders, the last 14 days, best sellers and sales per location.
// Each part shows only for users with its pages (the API leaves the others out).
@Component({
  selector: 'app-start',
  imports: [RouterLink, TranslocoDirective, PricePipe],
  templateUrl: './start.html',
})
export class Start implements OnInit {
  readonly userState = inject(UserStateService);
  private readonly license = inject(LicenseService);
  readonly company = inject(CompanyStateService);
  private readonly dashboardService = inject(DashboardService);
  private readonly shortcutService = inject(HomeShortcutService);
  private readonly notice = inject(NoticeService);
  private readonly transloco = inject(TranslocoService);

  // The user's routes in order (null: never chosen, the default set)
  private readonly chosen = signal<string[] | null>(null);
  // The pages this user may open, from the menus
  readonly allowedPages = computed(() => {
    this.userState.currentUser();   // re-evaluate when the user (and permissions) arrive
    return SHORTCUT_PAGES.filter(p => (Array.isArray(p.permission) ? this.userState.hasAnyPermission(p.permission) : this.userState.hasPermission(p.permission))
      && this.license.hasModule(p.module));
  });


  readonly shortcuts = computed(() => this.pagesOf(this.chosen() ?? DEFAULT_SHORTCUTS));

  // ---- Customize: the list being edited (saved with Save) ----
  editing = signal<string[] | null>(null);
  pageSearch = signal('');
  savingShortcuts = signal(false);
  readonly editingPages = computed(() => this.pagesOf(this.editing() ?? []));
  // The pages not chosen yet, by menu (narrowed by the search)
  readonly pagesToAdd = computed(() => {
    const chosen = new Set(this.editing() ?? []);
    const words = this.pageSearch().trim().toLowerCase().split(/\s+/).filter(w => w);
    const groups: { group: string; pages: ShortcutPage[] }[] = [];
    for (const p of this.allowedPages()) {
      if (chosen.has(p.route)) continue;
      const text = `${this.transloco.translate(p.label)} ${this.transloco.translate(p.group)}`.toLowerCase();
      if (!words.every(w => text.includes(w))) continue;
      let g = groups.find(x => x.group === p.group);
      if (!g) { g = { group: p.group, pages: [] }; groups.push(g); }
      g.pages.push(p);
    }
    return groups;
  });

  private pagesOf(routes: string[]): ShortcutPage[] {
    const allowed = this.allowedPages();
    return routes.map(r => allowed.find(p => p.route === r)).filter((p): p is ShortcutPage => !!p);
  }

  customize(): void {
    this.editing.set(this.shortcuts().map(p => p.route));
    this.pageSearch.set('');
  }

  addShortcut(route: string): void {
    this.editing.update(list => list && !list.includes(route) ? [...list, route] : list);
  }

  removeShortcut(route: string): void {
    this.editing.update(list => list ? list.filter(r => r !== route) : list);
  }

  moveShortcut(index: number, by: -1 | 1): void {
    this.editing.update(list => {
      if (!list) return list;
      const routes = this.editingPages().map(p => p.route);
      const to = index + by;
      if (to < 0 || to >= routes.length) return list;
      [routes[index], routes[to]] = [routes[to], routes[index]];
      return routes;
    });
  }

  saveShortcuts(): void {
    const routes = this.editingPages().map(p => p.route);
    this.savingShortcuts.set(true);
    this.shortcutService.save(routes).subscribe({
      next: (r) => { this.savingShortcuts.set(false); this.chosen.set(r.routes ?? routes); this.editing.set(null); },
      error: (err) => { this.savingShortcuts.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  async resetShortcuts(): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('start.shortcuts.confirmReset')))) return;
    this.savingShortcuts.set(true);
    this.shortcutService.reset().subscribe({
      next: () => { this.savingShortcuts.set(false); this.chosen.set(null); this.editing.set(null); },
      error: (err) => { this.savingShortcuts.set(false); this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error'); }
    });
  }

  dashboard = signal<Dashboard | null>(null);
  loading = signal(true);

  // The tallest day of the chart (bars are drawn against it)
  readonly maxDay = computed(() => Math.max(1, ...(this.dashboard()?.sales?.days ?? []).map(d => d.amount)));
  readonly maxLocation = computed(() => Math.max(1, ...(this.dashboard()?.sales?.locations ?? []).map(l => l.amount)));
  readonly hasAnything = computed(() => {
    const d = this.dashboard();
    return !!d && (d.sales != null || d.pendingOnlineOrders != null || d.receivables != null || d.stock != null || d.openPurchaseOrders != null);
  });

  ngOnInit(): void {
    this.load();
    this.shortcutService.get().subscribe({ next: (r) => this.chosen.set(r.routes ?? null), error: () => {} });
  }

  load(): void {
    this.loading.set(true);
    this.dashboardService.get().subscribe({
      next: (d) => { this.dashboard.set(d); this.loading.set(false); },
      error: () => this.loading.set(false)
    });
  }

  // Change against the earlier figure, in percent (null when there is nothing to compare with)
  change(now: number, before: number): number | null {
    if (!before) return null;
    return Math.round((now - before) / before * 1000) / 10;
  }

  // dd-MM under the bars (14 of them: no room for the year), dd-MM-yyyy in the tooltip
  dayLabel(date: string, full = false): string {
    const d = new Date(date);
    const short = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    return full ? `${short}-${d.getFullYear()}` : short;
  }

  isToday(date: string): boolean {
    const d = new Date(date), t = new Date();
    return d.getFullYear() === t.getFullYear() && d.getMonth() === t.getMonth() && d.getDate() === t.getDate();
  }
}
