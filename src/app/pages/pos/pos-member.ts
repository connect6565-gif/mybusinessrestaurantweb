import { Component, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { TranslocoDirective } from '@jsverse/transloco';
import { LoyaltyPosMember } from '../../shared/interfaces/loyalty';
import { PricePipe } from '../../shared/pipes/price.pipe';

// The loyalty member of the sale (both POS designs): card, tier, points and their value, the tier's discount, and
// "Pay with points" (the points that pay the rest, not more than the balance).
//   <app-pos-member [member]="member()" [points]="pointsForRest()" [canPay]="..." (pay)="payWithPoints()" />
@Component({
  selector: 'app-pos-member',
  imports: [TranslocoDirective, DecimalPipe, PricePipe],
  template: `
<ng-container *transloco="let t">
@if (member(); as m) {
<div class="rounded-lg border-2 p-2 text-xs space-y-1 bg-white" [style.border-color]="m.tierColor || '#9ca3af'">
    <div class="flex items-center justify-between gap-2">
        <span class="inline-flex items-center gap-1 font-semibold text-gray-700"><i class="fa-solid fa-id-card"></i><span dir="ltr">{{ m.cardNo }}</span></span>
        <span class="px-2 py-0.5 rounded-full text-white text-[11px] font-semibold" [style.background]="m.tierColor || '#6b7280'">{{ m.tierName }}</span>
    </div>
    @if (!m.canUse) {
    <div class="text-red-600">{{ t('pos.loyalty.notActive') }}</div>
    } @else {
    <div class="flex justify-between">
        <span class="text-gray-500">{{ t('pos.loyalty.balance') }}</span>
        <span class="font-bold">{{ m.pointsBalance | number }} <span class="font-normal text-gray-500">({{ m.balanceValue | price }})</span></span>
    </div>
    @if (m.expiringSoon > 0) {
    <div class="text-amber-700 font-semibold">{{ t('pos.loyalty.expiringSoon', { points: (m.expiringSoon | number) }) }}</div>
    }
    @if (m.discountPercent > 0) {
    <div class="flex justify-between"><span class="text-gray-500">{{ t('pos.loyalty.tierDiscount') }}</span><span class="font-semibold">{{ m.discountPercent }}%</span></div>
    }
    @if (canPay()) {
    <button type="button" (click)="pay.emit()" [disabled]="points() < m.minRedeem || points() <= 0"
        class="touch-big w-full mt-1 rounded-lg border border-amber-500 bg-amber-50 text-amber-900 font-bold py-2 hover:bg-amber-100 disabled:opacity-40">
        <i class="fa-solid fa-star me-1"></i>{{ t('pos.loyalty.pay', { points: (points() | number), amount: (points() * m.pointValue | price) }) }}
    </button>
    @if (points() > 0 && points() < m.minRedeem) {
    <div class="text-gray-500">{{ t('pos.loyalty.minRedeem', { min: m.minRedeem }) }}</div>
    }
    }
    }
</div>
}
</ng-container>`,
})
export class PosMember {
  readonly member = input<LoyaltyPosMember | null>(null);
  readonly points = input<number>(0);         // the points that would pay the rest
  readonly canPay = input<boolean>(false);
  readonly pay = output<void>();
}
