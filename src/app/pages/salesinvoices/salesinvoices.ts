import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { WhatsAppService } from '../../core/services/whatsapp/whatsapp-service';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { SalesInvoiceListItem, SalesInvoiceService, SalesRep } from '../../core/services/sales/salesinvoiceservice';
import { LanguageService } from '../../core/i18n/languageservice';
import { openPdf } from '../../shared/utils/open-pdf';
import { DateInput } from '../../shared/components/date-input/date-input';
import { Pager } from '../../shared/components/pager/pager';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Sales > Sales invoices: credit sales to wholesale customers, a page at a time, filtered by dates, status and
// a search, with Open and Print beside each. New opens the invoice page (/salesinvoice/new).
@Component({
  selector: 'app-salesinvoices',
  imports: [ToolbarBack, PricePipe, DateInput, Pager, CommonModule, FormsModule, RouterLink, TranslocoDirective],
  templateUrl: './salesinvoices.html',
})
export class Salesinvoices implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  private readonly service = inject(SalesInvoiceService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  dateFrom = signal(isoDate(-30));
  dateTo = signal(isoDate(0));
  statusFilter = signal<number | null>(null);
  onlyOpen = signal(false);
  listSearch = signal('');
  repFilter = signal<number | null>(null);
  salesReps = signal<SalesRep[]>([]);
  list = signal<SalesInvoiceListItem[]>([]);
  listLoading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly totals = computed(() => {
    const live = this.list().filter(r => r.statusId !== 3);
    return {
      total: round3(live.reduce((s, r) => s + r.totalAmount, 0)),
      outstanding: round3(live.filter(r => r.statusId === 2).reduce((s, r) => s + r.outstanding, 0)),
    };
  });

  ngOnInit(): void {
    // Old links (/salesinvoices?id=12) open the invoice page
    const id = Number(this.route.snapshot.queryParamMap.get('id'));
    if (id) {
      this.router.navigate(['/salesinvoice', id], { replaceUrl: true });
      return;
    }
    this.service.salesReps().subscribe({ next: (list) => this.salesReps.set(list ?? []), error: () => this.salesReps.set([]) });
    this.loadList();
  }

  loadList(): void {
    this.listLoading.set(true);
    this.page.set(1);
    this.service.searchInvoices({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      statusId: this.statusFilter(),
      onlyOpen: this.onlyOpen(),
      search: this.listSearch().trim() || null,
      salesRepId: this.repFilter()
    }).subscribe({
      next: (list) => { this.listLoading.set(false); this.list.set(list ?? []); },
      error: (e) => { this.listLoading.set(false); this.showError(e); }
    });
  }

  print(id: number): void {
    openPdf(this.service.printInvoice(id, this.language.current()), (err) => this.showError(err), this.transloco);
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
