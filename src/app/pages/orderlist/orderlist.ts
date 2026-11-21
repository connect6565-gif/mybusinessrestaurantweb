import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { WhatsAppService } from '../../core/services/whatsapp/whatsapp-service';
import { Order } from '../../core/services/order/order';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { openPdf } from '../../shared/utils/open-pdf';
import { LanguageService } from '../../core/i18n/languageservice';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DateInput } from '../../shared/components/date-input/date-input';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { Pager } from '../../shared/components/pager/pager';

import { NoticeService } from '../../core/services/notice/notice-service';
@Component({
  selector: 'app-orderlist',
  imports: [PricePipe, Pager, DateInput, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './orderlist.html',
  styleUrl: './orderlist.css',
})
export class Orderlist implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  private orderService = inject(Order);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  // Order status 6 = Cancelled (see the OrderStatus table)
  readonly cancelledStatus = 6;
  busyOrderId = signal<number | null>(null);

  orders = signal<any[]>([]);
  isLoading = signal(false);

  // The orders found, a page at a time
  page = signal(1);
  pageSize = signal(25);
  readonly pagedOrders = computed(() => this.orders().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  // ---- Search filters (all optional) ----
  orderNumber = signal('');
  customer = signal('');
  dateFrom = signal('');
  dateTo = signal('');
  orderTypeId = signal<number | null>(null);      // 1 = POS, 2 = online
  readonly hasFilters = computed(() => !!(this.orderNumber().trim() || this.customer().trim() || this.dateFrom() || this.dateTo() || this.orderTypeId()));
  readonly onlineType = 2;

  ngOnInit() {
    this.loadOrders();
  }

  loadOrders() {
    if (this.dateFrom() && this.dateTo() && this.dateFrom() > this.dateTo()) {
      this.notice.say(this.transloco.translate('orders.messages.invalidDateRange'), 'warning');
      return;
    }
    this.isLoading.set(true);
    this.orderService.searchOrders({
      orderNumber: this.orderNumber().trim() || null,
      customer: this.customer().trim() || null,
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      orderTypeId: this.orderTypeId()
    }).subscribe({
      next: (data) => {
        this.orders.set(data);
        this.page.set(1);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error(err);
        this.isLoading.set(false);
      }
    });
  }

  clearFilters(): void {
    this.orderNumber.set('');
    this.customer.set('');
    this.dateFrom.set('');
    this.dateTo.set('');
    this.orderTypeId.set(null);
    this.loadOrders();
  }

  statusClass(statusId: number): string {
    switch (statusId) {
      case 6: return 'bg-red-100 text-red-700';                                  // Cancelled
      case 2: case 5: return 'bg-emerald-100 text-emerald-700';                      // Paid, Delivered
      case 7: case 8: return 'bg-gray-200 text-gray-700';                        // Returned, Refunded
      default: return 'bg-yellow-100 text-yellow-700';
    }
  }

  printReceipt(order: any): void {
    openPdf(this.orderService.getReceipt(order.orderId, this.language.current()), (err) => {
      if (err.status === 403) return; // already reported by the interceptor
      this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
    }, this.transloco);
  }

  async cancelOrder(order: any): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('orders.messages.confirmCancel', { id: order.orderId }), { danger: true }))) return;
    this.run(order.orderId, this.orderService.cancelOrder(order.orderId), 'orders.messages.cancelled');
  }

  async deleteOrder(order: any): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('orders.messages.confirmDelete', { id: order.orderId }), { danger: true }))) return;
    this.run(order.orderId, this.orderService.deleteOrder(order.orderId), 'orders.messages.deleted');
  }

  private run(orderId: number, request: ReturnType<Order['cancelOrder']>, doneKey: string): void {
    this.busyOrderId.set(orderId);
    request.subscribe({
      next: () => {
        this.busyOrderId.set(null);
        this.notice.say(this.transloco.translate(doneKey), 'success');
        this.loadOrders();
      },
      error: (err) => {
        this.busyOrderId.set(null);
        if (err.status === 403) return; // already reported by the interceptor
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

}
