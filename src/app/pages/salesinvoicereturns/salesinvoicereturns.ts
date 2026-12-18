import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { InvoiceReturnListItem, SalesInvoiceService } from '../../core/services/sales/salesinvoiceservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { openPdf } from '../../shared/utils/open-pdf';
import { DateInput } from '../../shared/components/date-input/date-input';
import { Pager } from '../../shared/components/pager/pager';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Sales > Sales invoice returns: items of posted sales invoices that came back, a page at a time, filtered by dates,
// status and a search (return code, invoice code, customer), with Open and Print beside each. New opens the return
// page (/salesinvoicereturn/new), where the invoice is chosen.
@Component({
  selector: 'app-salesinvoicereturns',
  imports: [ToolbarBack, PricePipe, DateInput, Pager, CommonModule, FormsModule, RouterLink, TranslocoDirective],
  templateUrl: './salesinvoicereturns.html',
})
export class Salesinvoicereturns implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);

  dateFrom = signal(isoDate(-30));
  dateTo = signal(isoDate(0));
  statusFilter = signal<number | null>(null);
  listSearch = signal('');
  list = signal<InvoiceReturnListItem[]>([]);
  listLoading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly total = computed(() => round3(this.list().filter(r => r.statusId !== 3).reduce((s, r) => s + r.totalAmount, 0)));

  ngOnInit(): void {
    this.loadList();
  }

  loadList(): void {
    this.listLoading.set(true);
    this.page.set(1);
    this.service.searchInvoiceReturns({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      statusId: this.statusFilter(),
      search: this.listSearch().trim() || null
    }).subscribe({
      next: (list) => { this.listLoading.set(false); this.list.set(list ?? []); },
      error: (e) => { this.listLoading.set(false); this.showError(e); }
    });
  }

  print(id: number): void {
    openPdf(this.service.printInvoiceReturn(id, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  statusKey(statusId: number): string {
    return statusId === 2 ? 'posted' : statusId === 3 ? 'cancelled' : 'saved';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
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
