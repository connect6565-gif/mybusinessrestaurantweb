import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { WhatsAppService } from '../../core/services/whatsapp/whatsapp-service';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Salesreturnservice } from '../../core/services/sales/salesreturnservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { openPdf } from '../../shared/utils/open-pdf';
import { SalesReturnListItem } from '../../shared/interfaces/sales-return';
import { DateInput } from '../../shared/components/date-input/date-input';
import { Pager } from '../../shared/components/pager/pager';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Sales > Sales returns: the returns made, a page at a time, filtered by dates and a search, with View, Print
// and Cancel beside each. New opens the return page (/salesreturn/new: find the sale, choose what comes back).
@Component({
  selector: 'app-salesreturns',
  imports: [ToolbarBack, PricePipe, DateInput, Pager, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './salesreturns.html',
})
export class Salesreturns implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  private readonly service = inject(Salesreturnservice);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  dateFrom = signal(isoDate(-30));
  dateTo = signal(isoDate(0));
  listSearch = signal('');
  returns = signal<SalesReturnListItem[]>([]);
  listLoading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.returns().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly total = computed(() => round3(this.returns().filter(r => r.statusId !== 2).reduce((s, r) => s + r.totalAmount, 0)));

  ngOnInit(): void {
    // Old links (Orders > the order > return items: /salesreturns?orderId=12) open a new return of that sale
    const orderId = Number(this.route.snapshot.queryParamMap.get('orderId'));
    if (orderId) {
      this.router.navigate(['/salesreturn/new'], { queryParams: { orderId }, replaceUrl: true });
      return;
    }
    this.loadReturns();
  }

  loadReturns(): void {
    this.listLoading.set(true);
    this.page.set(1);
    this.service.search({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      search: this.listSearch().trim() || null
    }).subscribe({
      next: (list) => { this.listLoading.set(false); this.returns.set(list ?? []); },
      error: (err) => { this.listLoading.set(false); this.showError(err); }
    });
  }

  printReceipt(id: number): void {
    openPdf(this.service.receipt(id, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  async cancelReturn(item: SalesReturnListItem): Promise<void> {
    if (!item.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('salesReturn.messages.confirmCancel', { code: item.returnCode }), { danger: true }))) return;
    this.service.cancel(item.salesReturnId).subscribe({
      next: () => this.loadReturns(),
      error: (err) => this.showError(err)
    });
  }

  // Why a return cannot be cancelled any more
  lockReason(item: SalesReturnListItem): string {
    if (item.statusId === 2) return this.transloco.translate('salesReturn.cancelled');
    if (item.zReportId) return this.transloco.translate('salesReturn.lockedZ');
    if (item.isPosted) return this.transloco.translate('salesReturn.lockedPosted');
    return '';
  }

  private showError(err: any): void {
    if (err?.status === 403) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(addDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
