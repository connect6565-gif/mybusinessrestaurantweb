import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { LandedCostListItem } from '../../../shared/interfaces/landed-cost';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Purchasing > Landed costs: the documents that add freight, customs, insurance ... to posted receivings, filtered by
// dates, status and a search (code, purchase order, receiving, invoice no.). New opens the document (/landedcost/new).
@Component({
  selector: 'app-landedcosts',
  imports: [ToolbarBack, PricePipe, DateInput, Pager, CommonModule, FormsModule, RouterLink, TranslocoDirective],
  templateUrl: './landedcosts.html',
})
export class LandedCosts implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly service = inject(LandedCostService);
  private readonly transloco = inject(TranslocoService);

  dateFrom = signal(isoDate(-90));
  dateTo = signal(isoDate(0));
  statusFilter = signal<number | null>(null);
  search = signal('');
  list = signal<LandedCostListItem[]>([]);
  loading = signal(false);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly total = computed(() => this.list().filter(r => r.statusId !== 3).reduce((s, r) => s + r.totalAmount, 0));

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.page.set(1);
    this.service.search({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      statusId: this.statusFilter(),
      search: this.search().trim() || null,
    }).subscribe({
      next: (list) => { this.loading.set(false); this.list.set(list ?? []); },
      error: (err) => {
        this.loading.set(false);
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  statusKey(id: number): string {
    return id === 2 ? 'posted' : id === 3 ? 'cancelled' : 'saved';
  }
}

function isoDate(addDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + addDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
