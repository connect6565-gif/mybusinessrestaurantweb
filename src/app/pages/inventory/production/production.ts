import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { Productionservice } from '../../../core/services/Inventory/productionservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ILocation } from '../../../shared/interfaces/location';
import { Production, ProductionListItem } from '../../../shared/interfaces/production';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { Pager } from '../../../shared/components/pager/pager';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
// Inventory > Production: the production batches, a page at a time, with the actions of each beside it
// (open, post / unpost, cancel). New opens the production page (/production/new).
@Component({
  selector: 'app-production',
  imports: [ToolbarBack, PricePipe, Pager, SearchSelect, SearchOptionsPipe, DateInput, CommonModule, RouterLink, TranslocoDirective],
  templateUrl: './production.html',
})
export class ProductionPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Productionservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);

  locations = signal<ILocation[]>([]);

  dateFrom = signal(isoDate(-30));
  dateTo = signal(isoDate(0));
  filterLocationId = signal<number | null>(null);
  filterStatusId = signal<number | null>(null);
  listSearch = signal('');
  productions = signal<ProductionListItem[]>([]);
  listLoading = signal(false);
  busyId = signal<number | null>(null);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.productions().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (list) => this.locations.set(leafLocations(list)),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.search();
  }

  search(): void {
    this.listLoading.set(true);
    this.service.search({
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      locationId: this.filterLocationId(),
      statusId: this.filterStatusId(),
      search: this.listSearch().trim() || null,
    }).subscribe({
      next: (list) => { this.productions.set(list ?? []); this.page.set(1); this.listLoading.set(false); },
      error: (err) => { this.listLoading.set(false); this.showError(err); }
    });
  }

  // ---- Row actions ----
  async post(p: ProductionListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('production.messages.confirmPost')))) return;
    this.run(p, this.service.post(p.productionId), 'production.messages.posted');
  }

  async unpost(p: ProductionListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('production.messages.confirmUnpost'), { danger: true }))) return;
    this.run(p, this.service.unpost(p.productionId), 'production.messages.unposted');
  }

  async cancel(p: ProductionListItem): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('production.messages.confirmCancel'), { danger: true }))) return;
    this.run(p, this.service.cancel(p.productionId), 'production.messages.cancelled');
  }

  private run(p: ProductionListItem, request: Observable<Production>, messageKey: string): void {
    this.busyId.set(p.productionId);
    request.subscribe({
      next: (r) => {
        this.busyId.set(null);
        // The row takes its new status and costs; the page stays where it is
        this.productions.update(list => list.map(x => x.productionId === r.productionId
          ? { ...x, statusId: r.statusId, totalCost: r.totalCost, unitCost: r.unitCost }
          : x));
        this.notice.say(this.transloco.translate(messageKey, { code: r.productionCode }), 'warning');
      },
      error: (err) => { this.busyId.set(null); this.showError(err); }
    });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;   // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
