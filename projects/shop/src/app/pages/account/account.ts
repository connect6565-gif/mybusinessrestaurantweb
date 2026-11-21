import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { MyAccountService } from '@core/services/shop/myaccountservice';
import { LoyaltyService } from '@core/services/sales/loyaltyservice';
import { MarketingConsent, MyAccount, MyAccountOrder, MyAccountOrderDetail, MyAccountPoints } from '@shared/interfaces/my-account';
import { LoyaltyPosMember } from '@shared/interfaces/loyalty';
import { PricePipe } from '@shared/pipes/price.pipe';
import { environment } from '@core/environments/environment';

type Tab = 'profile' | 'orders' | 'membership';

// My account (/account, /account?tab=orders): the signed-in customer's details (name, phone, delivery address; the
// e-mail is the sign-in), their orders online and in our stores with the lines and payments of each, and their
// loyalty membership (card, tier, points, what expires soon, the points history).
@Component({
  selector: 'app-account',
  imports: [TranslocoDirective, RouterLink, DatePipe, DecimalPipe, PricePipe],
  templateUrl: './account.html',
})
export class Account implements OnInit {
  private readonly service = inject(MyAccountService);
  private readonly loyalty = inject(LoyaltyService);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tab = signal<Tab>('profile');
  readonly account = signal<MyAccount | null>(null);
  readonly loading = signal(true);

  // ---- Profile ----
  readonly name = signal('');
  readonly phone = signal('');
  readonly address = signal('');
  readonly city = signal('');
  readonly saving = signal(false);
  readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  // ---- Marketing messages (optional consent, saved at once) ----
  readonly marketing = signal<MarketingConsent | null>(null);
  readonly marketingSaving = signal(false);
  readonly marketingError = signal(false);

  // ---- Orders ----
  readonly orders = signal<MyAccountOrder[] | null>(null);
  readonly openOrder = signal<MyAccountOrderDetail | null>(null);
  readonly openingId = signal<number | null>(null);

  // ---- Membership ----
  readonly member = signal<LoyaltyPosMember | null | undefined>(undefined);
  readonly points = signal<MyAccountPoints[]>([]);
  readonly showMembership = computed(() => !!this.member());

  ngOnInit(): void {
    const t = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    if (t === 'orders' || t === 'membership') this.tab.set(t);
    this.service.get().subscribe({
      next: (a) => {
        this.loading.set(false);
        this.account.set(a);
        this.name.set(a.customerName ?? '');
        this.phone.set(a.phone ?? '');
        this.address.set(a.address ?? '');
        this.city.set(a.city ?? '');
      },
      error: () => this.loading.set(false)
    });
    this.loyalty.me().subscribe({ next: (m) => this.member.set(m), error: () => this.member.set(null) });
    this.service.marketing().subscribe({ next: (c) => this.marketing.set(c), error: () => this.marketing.set(null) });
    if (this.tab() !== 'profile') this.loadTab(this.tab());
  }

  show(tab: Tab): void {
    this.tab.set(tab);
    this.router.navigate([], { queryParams: { tab: tab === 'profile' ? null : tab }, replaceUrl: true });
    this.loadTab(tab);
  }

  private loadTab(tab: Tab): void {
    if (tab === 'orders' && this.orders() === null) {
      this.service.orders().subscribe({ next: (l) => this.orders.set(l ?? []), error: () => this.orders.set([]) });
    }
    if (tab === 'membership' && this.points().length === 0) {
      this.service.points().subscribe({ next: (l) => this.points.set(l ?? []) });
    }
  }

  save(): void {
    if (!this.name().trim()) {
      this.message.set({ kind: 'error', text: this.transloco.translate('myAccount.nameRequired') });
      return;
    }
    this.saving.set(true);
    this.message.set(null);
    this.service.save({ customerName: this.name().trim(), phone: this.phone().trim() || null, address: this.address().trim() || null, city: this.city().trim() || null }).subscribe({
      next: (a) => {
        this.saving.set(false);
        this.account.set(a);
        this.message.set({ kind: 'ok', text: this.transloco.translate('myAccount.saved') });
      },
      error: (e) => {
        this.saving.set(false);
        this.message.set({ kind: 'error', text: e?.error?.message || this.transloco.translate('myAccount.saveFailed') });
      }
    });
  }

  setMarketing(consent: boolean): void {
    this.marketingSaving.set(true);
    this.marketingError.set(false);
    this.service.saveMarketing(consent).subscribe({
      next: (c) => { this.marketingSaving.set(false); this.marketing.set(c); },
      error: () => { this.marketingSaving.set(false); this.marketingError.set(true); }
    });
  }

  toggleOrder(o: MyAccountOrder): void {
    if (this.openOrder()?.orderId === o.orderId) { this.openOrder.set(null); return; }
    this.openingId.set(o.orderId);
    this.service.order(o.orderId).subscribe({
      next: (d) => { this.openingId.set(null); this.openOrder.set(d); },
      error: () => this.openingId.set(null)
    });
  }

  // Delivered / cancelled ...: the colour of the status
  statusClass(o: MyAccountOrder): string {
    switch (o.orderStatusId) {
      case 5: return 'bg-emerald-50 text-emerald-700';
      case 6: case 7: case 8: return 'bg-rose-50 text-rose-700';
      case 3: case 4: return 'bg-indigo-50 text-indigo-700';
      default: return 'bg-amber-50 text-amber-700';
    }
  }

  // An in-store sale is done at the till: no delivery status
  statusKey(o: MyAccountOrder): string {
    if (o.orderTypeId !== 2) return o.orderStatusId === 6 ? 'myAccount.status.6' : 'myAccount.status.store';
    return 'myAccount.status.' + o.orderStatusId;
  }

  imageUrl(url: string | null): string {
    if (!url) return '';
    if (/^https?:\/\//.test(url)) return url;
    return `${(environment.baseUrl ?? '').replace(/\/+$/, '')}/${url.replace(/^\/+/, '')}`;
  }
}
