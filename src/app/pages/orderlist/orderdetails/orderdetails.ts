import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Order } from '../../../core/services/order/order';
import { LanguageService } from '../../../core/i18n/languageservice';
import { OrderDetailsView, OrderLineView } from '../../../shared/dto/order-details';
import { openPdf } from '../../../shared/utils/open-pdf';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// One order with its lines and payments (opened from the Orders list)
@Component({
  selector: 'app-orderdetails',
  imports: [ToolbarBack, PricePipe, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './orderdetails.html',
})
export class Orderdetails implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly orderService = inject(Order);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly userState = inject(UserStateService);

  // Items of a POS sale can be returned from Sales Returns
  readonly canReturn = computed(() => this.userState.hasPermission(Permission.SalesReturns));

  // Order status 6 = Cancelled, payment status 2 = Paid
  readonly cancelledStatus = 6;
  readonly paidStatus = 2;
  readonly onlineType = 2;

  // Online orders: what can be done next. Cash on delivery is unpaid until its cash is collected.
  readonly isOnline = computed(() => this.order()?.orderTypeId === this.onlineType);
  readonly isOpenOnline = computed(() => {
    const o = this.order();
    return !!o && o.orderTypeId === this.onlineType && o.orderStatusId !== 6 && o.orderStatusId < 5;
  });
  readonly awaitsCash = computed(() => {
    const o = this.order();
    return this.isOpenOnline() && !!o && o.paymentStatusId !== this.paidStatus && o.payments.length === 0;
  });
  // Items can be returned once something was paid (an unpaid online order is cancelled instead)
  readonly canReturnOrder = computed(() => {
    const o = this.order();
    return !!o && this.canReturn() && o.orderStatusId !== this.cancelledStatus && !!o.locationId
      && (o.orderTypeId !== this.onlineType || o.paymentStatusId === this.paidStatus);
  });

  order = signal<OrderDetailsView | null>(null);
  isLoading = signal(true);
  notFound = signal(false);
  isBusy = signal(false);

  readonly lineDiscounts = computed(() => (this.order()?.lines ?? []).reduce((sum, l) => sum + l.discountAmount, 0));
  readonly totalPaid = computed(() => (this.order()?.payments ?? []).reduce((sum, p) => sum + p.amountPaid, 0));
  readonly totalQuantity = computed(() => (this.order()?.lines ?? []).reduce((sum, l) => sum + l.quantity, 0));
  // Sold below the normal price (a special price): what the customer saved
  readonly saved = computed(() => (this.order()?.lines ?? []).reduce((sum, l) => sum + this.lineSaving(l), 0));
  // The cost of what was sold (the API sends it only to those who manage orders)
  readonly showCost = computed(() => (this.order()?.lines ?? []).some(l => l.avgCost != null));
  readonly totalCost = computed(() => (this.order()?.lines ?? []).reduce((sum, l) => sum + (l.avgCost ?? 0) * l.quantity, 0));

  priceBefore(line: OrderLineView): number | null {
    return line.originalPrice != null && line.originalPrice > line.unitPrice ? line.originalPrice : null;
  }

  lineSaving(line: OrderLineView): number {
    const before = this.priceBefore(line);
    return before == null ? 0 : (before - line.unitPrice) * line.quantity;
  }

  ngOnInit(): void {
    const id = Number(this.route.snapshot.paramMap.get('id'));
    if (!id) {
      this.isLoading.set(false);
      this.notFound.set(true);
      return;
    }
    this.load(id);
  }

  load(id: number): void {
    this.isLoading.set(true);
    this.orderService.getOrderDetails(id).subscribe({
      next: (order) => {
        this.order.set(order);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        // 403 (another location) is reported by the interceptor
        if (err.status === 404 || err.status === 403) {
          this.notFound.set(true);
        } else {
          console.error('Failed to load order', err);
          this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
        }
      }
    });
  }

  // The Arabic or English name, falling back to the other
  pick(en: string | null | undefined, ar: string | null | undefined): string {
    return (this.language.current() === 'ar' ? (ar || en) : (en || ar)) ?? '';
  }

  printReceipt(): void {
    const order = this.order();
    if (!order) return;
    openPdf(this.orderService.getReceipt(order.orderId, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  async cancelOrder(): Promise<void> {
    const order = this.order();
    if (!order || !(await this.notice.ask(this.transloco.translate('orders.messages.confirmCancel', { id: order.orderId }), { danger: true }))) return;
    this.isBusy.set(true);
    this.orderService.cancelOrder(order.orderId).subscribe({
      next: () => {
        this.isBusy.set(false);
        this.notice.say(this.transloco.translate('orders.messages.cancelled'), 'success');
        this.load(order.orderId);
      },
      error: (err) => {
        this.isBusy.set(false);
        this.showError(err);
      }
    });
  }

  async deleteOrder(): Promise<void> {
    const order = this.order();
    if (!order || !(await this.notice.ask(this.transloco.translate('orders.messages.confirmDelete', { id: order.orderId }), { danger: true }))) return;
    this.isBusy.set(true);
    this.orderService.deleteOrder(order.orderId).subscribe({
      next: () => {
        this.isBusy.set(false);
        this.notice.say(this.transloco.translate('orders.messages.deleted'), 'success');
        this.router.navigate(['/orders']);
      },
      error: (err) => {
        this.isBusy.set(false);
        this.showError(err);
      }
    });
  }

  setStatus(statusId: number): void {
    const order = this.order();
    if (!order) return;
    this.isBusy.set(true);
    this.orderService.setOrderStatus(order.orderId, statusId).subscribe({
      next: () => {
        this.isBusy.set(false);
        this.load(order.orderId);
      },
      error: (err) => {
        this.isBusy.set(false);
        this.showError(err);
      }
    });
  }

  async collectCash(): Promise<void> {
    const order = this.order();
    if (!order) return;
    const amount = order.totalAmount.toFixed(3);
    if (!(await this.notice.ask(this.transloco.translate('orders.messages.confirmCollect', { id: order.orderId, amount, location: order.locationName ?? '' })))) return;
    this.isBusy.set(true);
    this.orderService.collectCashOnDelivery(order.orderId).subscribe({
      next: () => {
        this.isBusy.set(false);
        this.notice.say(this.transloco.translate('orders.messages.collected'), 'success');
        this.load(order.orderId);
      },
      error: (err) => {
        this.isBusy.set(false);
        this.showError(err);
      }
    });
  }

  statusClass(statusId: number): string {
    switch (statusId) {
      case 6: return 'bg-red-100 text-red-700';                                  // Cancelled
      case 2: case 5: return 'bg-emerald-100 text-emerald-700';                      // Paid, Delivered
      case 7: case 8: return 'bg-gray-200 text-gray-700';                        // Returned, Refunded
      default: return 'bg-yellow-100 text-yellow-700';
    }
  }

  private showError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
