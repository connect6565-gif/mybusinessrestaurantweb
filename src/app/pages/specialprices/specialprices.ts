import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { PricingService, SpecialPrice, SpecialPriceState } from '../../core/services/pricing/pricingservice';
import { LocationService } from '../../core/services/location/locationservice';
import { ILocation } from '../../shared/interfaces/location';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { Pager } from '../../shared/components/pager/pager';
import { PricePipe } from '../../shared/pipes/price.pipe';
import { NoticeService } from '../../core/services/notice/notice-service';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';

// Products > Special prices: promotion prices for a product unit between two dates, for the POS and / or the
// online shop, at one location or all, a page at a time, with Edit and Delete beside each. New opens the
// promotion page (/specialprice/new: the place and dates once, a row per product).
@Component({
  selector: 'app-specialprices',
  imports: [ToolbarBack, PricePipe, Pager, CommonModule, RouterLink, TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './specialprices.html',
})
export class Specialprices implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(PricingService);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);

  locations = signal<ILocation[]>([]);
  list = signal<SpecialPrice[]>([]);
  loading = signal(false);

  // Filters
  search = signal('');
  filterLocationId = signal<number | null>(null);
  state = signal<SpecialPriceState>(1);

  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (all) => this.locations.set((all ?? []).filter(l => l.isLeaf !== false)),
      error: (e) => this.showError(e)
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.page.set(1);
    this.service.searchSpecialPrices({ search: this.search().trim() || null, locationId: this.filterLocationId(), state: this.state() }).subscribe({
      next: (rows) => { this.list.set(rows ?? []); this.loading.set(false); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  setState(value: string): void {
    this.state.set(Number(value) as SpecialPriceState);
    this.load();
  }

  setFilterLocation(id: number | string | null): void {
    this.filterLocationId.set(Number(id) || null);
    this.load();
  }

  // The special price against the unit's own price, e.g. -15%
  percentOff(special: number, regular: number | null | undefined): string {
    if (!regular || !special) return '';
    const pct = Math.round((special - regular) / regular * 1000) / 10;
    return `${pct > 0 ? '+' : ''}${pct}%`;
  }

  async remove(row: SpecialPrice): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('specialPrices.confirmDelete', { name: row.productName ?? '' }), { danger: true }))) return;
    this.service.deleteSpecialPrice(row.specialPriceId).subscribe({
      next: () => this.load(),
      error: (e) => this.showError(e)
    });
  }

  date(value: string): string {
    const [y, m, d] = (value ?? '').slice(0, 10).split('-');
    return d ? `${d}-${m}-${y}` : '';
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
