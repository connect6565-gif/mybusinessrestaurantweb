import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { AssetService } from '../../../core/services/asset/assetservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { AssetCategory, AssetListItem } from '../../../shared/interfaces/asset';
import { ILocation } from '../../../shared/interfaces/location';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Fixed assets > Assets: the register of the user's locations, a page at a time, with their cost and book value.
// + opens a new asset (/asset/new).
@Component({
  selector: 'app-assetlist',
  imports: [ToolbarBack, PricePipe, Pager, CommonModule, RouterLink, TranslocoDirective, SearchSelect, SearchOptionsPipe],
  templateUrl: './assetlist.html',
})
export class AssetListPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AssetService);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);

  categories = signal<AssetCategory[]>([]);
  locations = signal<ILocation[]>([]);
  search = signal('');
  categoryId = signal<number | null>(null);
  locationId = signal<number | null>(null);
  statusId = signal<number | null>(2);

  list = signal<AssetListItem[]>([]);
  loading = signal(false);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly totals = computed(() => this.list().reduce((s, a) => ({
    cost: s.cost + a.cost, accumulated: s.accumulated + a.accumulated, book: s.book + (a.statusId === 3 ? 0 : a.bookValue)
  }), { cost: 0, accumulated: 0, book: 0 }));

  ngOnInit(): void {
    this.service.categories().subscribe({ next: l => this.categories.set(l ?? []), error: () => {} });
    this.locationService.getAssigned().subscribe({ next: l => this.locations.set(leafLocations(l)), error: () => {} });
    this.find();
  }

  find(): void {
    this.loading.set(true);
    this.service.search({ search: this.search().trim() || null, categoryId: this.categoryId(), locationId: this.locationId(), statusId: this.statusId() })
      .subscribe({
        next: (list) => { this.list.set(list ?? []); this.page.set(1); this.loading.set(false); },
        error: (err) => { this.loading.set(false); this.showError(err); }
      });
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-red-100 text-red-700'
      : statusId === 4 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private showError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}
