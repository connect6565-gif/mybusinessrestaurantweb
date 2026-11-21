import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { PosCustomerAccount, PosCustomerOrder, PosCustomerService, PosOrderDetails } from '../../core/services/sales/poscustomerservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { PricePipe } from '../../shared/pipes/price.pipe';

// The customer account of the sale's customer (every POS design): details and totals, loyalty membership, the latest
// orders (the cashier's locations; one opens with its lines and payments) and the points history.
//   @if (showCustomerAccount()) { <app-pos-customer-account [customerId]="id" (closed)="showCustomerAccount.set(false)" /> }
@Component({
  selector: 'app-pos-customer-account',
  imports: [TranslocoDirective, DatePipe, DecimalPipe, PricePipe],
  template: `
<ng-container *transloco="let t">
<div class="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3" (click)="closed.emit()">
    <div class="w-full max-w-4xl max-h-[92vh] bg-white rounded-xl shadow-2xl flex flex-col overflow-hidden" (click)="$event.stopPropagation()">
        <div class="flex items-center justify-between px-4 py-3 border-b bg-gray-50">
            <h3 class="font-bold text-gray-800"><i class="fa-solid fa-user-gear text-green-700 me-2"></i>{{ t('posCustomer.title') }}
                @if (account(); as a) { <span class="font-normal text-gray-500"> · {{ a.customerName }}</span> }</h3>
            <button type="button" (click)="closed.emit()" class="text-gray-400 hover:text-red-500 text-lg" [title]="t('common.close')"><i class="fa fa-times"></i></button>
        </div>

        <div class="overflow-y-auto p-4 space-y-3 text-sm">
            @if (loading()) {
            <div class="py-10 text-center text-gray-400"><i class="fa fa-spinner fa-spin text-2xl"></i></div>
            } @else if (error()) {
            <div class="p-3 rounded-lg bg-red-50 text-red-700">{{ error() }}</div>
            } @else if (account(); as a) {
            <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
                <!-- Details and totals -->
                <div class="md:col-span-2 rounded-lg border p-3 grid grid-cols-2 gap-x-4 gap-y-1.5">
                    <div><span class="text-gray-500">{{ t('common.phone') }}:</span> <span class="font-semibold" dir="ltr">{{ a.phone || '—' }}</span></div>
                    <div><span class="text-gray-500">{{ t('posCustomer.email') }}:</span> <span class="font-semibold" dir="ltr">{{ a.email || '—' }}</span></div>
                    <div class="col-span-2"><span class="text-gray-500">{{ t('posCustomer.address') }}:</span> <span class="font-semibold">{{ a.address || '—' }}</span></div>
                    <div><span class="text-gray-500">{{ t('posCustomer.since') }}:</span> <span class="font-semibold">{{ a.customerSince ? (a.customerSince | date:'dd-MM-yyyy') : '—' }}</span></div>
                    <div><span class="text-gray-500">{{ t('posCustomer.lastOrder') }}:</span> <span class="font-semibold">{{ a.lastOrderDate ? (a.lastOrderDate | date:'dd-MM-yyyy') : '—' }}</span></div>
                    <div><span class="text-gray-500">{{ t('posCustomer.orders') }}:</span> <span class="font-semibold">{{ a.orderCount }}</span></div>
                    <div><span class="text-gray-500">{{ t('posCustomer.spent') }}:</span> <span class="font-semibold">{{ a.totalSpent | price }}</span></div>
                    @if (!a.isActive) { <div class="col-span-2 text-red-600 font-semibold">{{ t('posCustomer.inactive') }}</div> }
                    @if (a.notes) { <div class="col-span-2 text-gray-600"><i class="fa-regular fa-note-sticky me-1"></i>{{ a.notes }}</div> }
                </div>

                <!-- Membership -->
                @if (a.member; as m) {
                <div class="rounded-lg border-2 p-3 space-y-1" [style.border-color]="m.tierColor || '#9ca3af'">
                    <div class="flex items-center justify-between">
                        <span class="font-semibold text-gray-700"><i class="fa-solid fa-id-card me-1"></i><span dir="ltr">{{ m.cardNo }}</span></span>
                        <span class="px-2 py-0.5 rounded-full text-white text-xs font-semibold" [style.background]="m.tierColor || '#6b7280'">{{ m.tierName }}</span>
                    </div>
                    <div class="text-2xl font-black text-green-800">{{ m.pointsBalance | number }} <span class="text-sm font-normal text-gray-500">({{ m.balanceValue | price }})</span></div>
                    @if (m.expiringSoon > 0) { <div class="text-amber-700 font-semibold text-xs">{{ t('pos.loyalty.expiringSoon', { points: (m.expiringSoon | number) }) }}</div> }
                    @if (m.discountPercent > 0) { <div class="text-xs text-gray-600">{{ t('pos.loyalty.tierDiscount') }}: {{ m.discountPercent }}%</div> }
                    @if (!m.canUse) { <div class="text-xs text-red-600">{{ t('pos.loyalty.notActive') }}</div> }
                </div>
                } @else {
                <div class="rounded-lg border border-dashed p-3 text-gray-400 flex items-center justify-center">{{ t('posCustomer.notMember') }}</div>
                }
            </div>

            <!-- Latest orders -->
            <div class="rounded-lg border overflow-hidden">
                <h4 class="px-3 py-2 font-bold text-gray-700 bg-gray-50 border-b">{{ t('posCustomer.latestOrders') }}</h4>
                @for (o of a.orders; track o.orderId) {
                <button type="button" (click)="toggle(o)" class="w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2 border-b last:border-none text-start hover:bg-gray-50">
                    <i class="fa-solid text-gray-400" [class.fa-globe]="o.orderTypeId === 2" [class.fa-store]="o.orderTypeId !== 2"></i>
                    <span class="font-bold w-20" dir="ltr">#{{ o.orderId }}</span>
                    <span class="text-gray-600 flex-1">{{ o.orderDate | date:'dd-MM-yyyy HH:mm' }} · {{ o.locationName }}</span>
                    @if (o.orderStatusId === 6) { <span class="text-xs px-2 py-0.5 rounded bg-red-50 text-red-700">{{ t('posCustomer.cancelled') }}</span> }
                    @if (o.returnedAmount > 0) { <span class="text-xs px-2 py-0.5 rounded bg-amber-50 text-amber-700">{{ t('posCustomer.returned') }} {{ o.returnedAmount | price }}</span> }
                    <span class="font-mono font-bold">{{ o.totalAmount | price }}</span>
                    <i class="fa-solid text-gray-400" [class.fa-chevron-down]="openId() !== o.orderId" [class.fa-chevron-up]="openId() === o.orderId"></i>
                </button>
                @if (openId() === o.orderId) {
                <div class="px-10 py-2 bg-gray-50 border-b text-xs">
                    @if (details(); as d) {
                    @for (l of d.lines; track $index) {
                    <div class="flex gap-3 py-0.5">
                        <span class="flex-1">{{ name(l.productNameEn, l.productNameAr) }}</span>
                        <span class="font-mono" dir="ltr">{{ l.quantity | number:'1.0-3' }} × {{ l.unitPrice | price }}</span>
                        <span class="font-mono font-semibold w-20 text-end">{{ l.lineTotal | price }}</span>
                    </div>
                    }
                    <div class="border-t mt-1 pt-1 text-gray-500">
                        @for (p of d.payments; track $index) {
                        <span class="me-4">{{ name(p.paymentMethodNameEn, p.paymentMethodNameAr) }}: <span class="font-mono">{{ p.amountPaid | price }}</span></span>
                        }
                    </div>
                    } @else { <i class="fa fa-spinner fa-spin text-gray-400"></i> }
                </div>
                }
                } @empty {
                <div class="px-3 py-4 text-center text-gray-400">{{ t('posCustomer.noOrders') }}</div>
                }
            </div>

            <!-- Points history -->
            @if (a.member) {
            <div class="rounded-lg border overflow-hidden">
                <h4 class="px-3 py-2 font-bold text-gray-700 bg-gray-50 border-b">{{ t('posCustomer.pointsHistory') }}</h4>
                @for (x of a.points; track x.transId) {
                <div class="flex items-center gap-3 px-3 py-1.5 border-b last:border-none text-xs" [class.text-gray-400]="x.isReversal">
                    <span class="w-32">{{ x.transDate | date:'dd-MM-yyyy HH:mm' }}</span>
                    <span class="flex-1">{{ t('loyalty.types.' + x.transType) }}
                        @if (x.orderId) { <span class="text-gray-400" dir="ltr"> #{{ x.orderId }}</span> }
                        @if (x.documentCode) { <span class="text-gray-400" dir="ltr"> {{ x.documentCode }}</span> }
                        @if (x.isReversal) { <span> ({{ t('loyalty.members.undone') }})</span> }</span>
                    <span class="font-mono font-bold" [class.text-green-700]="x.points > 0" [class.text-red-700]="x.points < 0" dir="ltr">{{ x.points > 0 ? '+' : '' }}{{ x.points | number }}</span>
                </div>
                } @empty {
                <div class="px-3 py-4 text-center text-gray-400">{{ t('loyalty.members.noHistory') }}</div>
                }
            </div>
            }
            }
        </div>
    </div>
</div>
</ng-container>`,
})
export class PosCustomerAccountView implements OnInit {
  private readonly service = inject(PosCustomerService);
  private readonly language = inject(LanguageService);

  readonly customerId = input.required<number>();
  readonly closed = output<void>();

  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly account = signal<PosCustomerAccount | null>(null);
  readonly openId = signal<number | null>(null);
  readonly details = signal<PosOrderDetails | null>(null);

  ngOnInit(): void {
    this.service.account(this.customerId()).subscribe({
      next: (a) => { this.loading.set(false); this.account.set(a); },
      error: (e) => { this.loading.set(false); this.error.set(e?.error?.message || e?.message || 'Error'); }
    });
  }

  toggle(o: PosCustomerOrder): void {
    if (this.openId() === o.orderId) { this.openId.set(null); return; }
    this.openId.set(o.orderId);
    this.details.set(null);
    this.service.orderDetails(o.orderId).subscribe({
      next: (d) => { if (this.openId() === o.orderId) this.details.set(d); },
      error: () => this.openId.set(null)
    });
  }

  name(en: string | null, ar: string | null): string {
    return (this.language.current() === 'ar' ? (ar || en) : (en || ar)) ?? '';
  }
}
