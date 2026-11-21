import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ReportHeader } from '../../../shared/components/ui/report-header/report-header';
import { Stockservice } from '../../../core/services/Inventory/stockservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { StockBalance } from '../../../shared/interfaces/stock-balance';
import { ILocation } from '../../../shared/interfaces/location';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

interface LocationStock {
  locationId: number;
  locationName: string;
  rows: StockBalance[];
  totalValue: number;
}

@Component({
  selector: 'app-stock',
  imports: [ToolbarBack, PricePipe, SearchSelect, SearchOptionsPipe, TranslocoDirective, DecimalPipe, DatePipe, RouterLink, ReportHeader],
  templateUrl: './stock.html',
  styleUrl: './stock.css',
})
export class Stock implements OnInit {
  private readonly stockService = inject(Stockservice);
  private readonly locationService = inject(LocationService);
  private readonly language = inject(LanguageService);

  locations = signal<ILocation[]>([]);
  balances = signal<StockBalance[]>([]);
  isLoading = signal(false);
  loadFailed = signal(false);

  // Filters: the location is applied by the API, the rest in the browser.
  locationId = signal<number | null>(null);
  searchText = signal('');
  hideZero = signal(false);

  readonly filtered = computed(() => {
    const query = this.searchText().trim().toLowerCase();
    return this.balances().filter(row =>
      (!this.hideZero() || row.qtyOnHand !== 0) &&
      (!query ||
        String(row.itemId) === query ||
        (row.productNameEn ?? '').toLowerCase().includes(query) ||
        (row.productNameAr ?? '').toLowerCase().includes(query)));
  });

  // One section per location, in the order the API returns them (by location name).
  readonly groups = computed<LocationStock[]>(() => {
    const byLocation = new Map<number, LocationStock>();
    for (const row of this.filtered()) {
      let group = byLocation.get(row.locationId);
      if (!group) {
        group = { locationId: row.locationId, locationName: row.locationName ?? String(row.locationId), rows: [], totalValue: 0 };
        byLocation.set(row.locationId, group);
      }
      group.rows.push(row);
      group.totalValue += row.stockValue;
    }
    return [...byLocation.values()];
  });

  readonly totalValue = computed(() => this.groups().reduce((sum, g) => sum + g.totalValue, 0));
  readonly itemCount = computed(() => new Set(this.filtered().map(r => r.itemId)).size);

  readonly selectedLocationName = computed(() =>
    this.locations().find(l => l.locationId === this.locationId())?.locationName ?? '');

  printedAt = signal(new Date());

  // Browser print of what is on screen; the print stylesheet hides the filters and navbar.
  print(): void {
    this.printedAt.set(new Date());
    setTimeout(() => window.print()); // let the header show the new time first
  }

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (res) => this.locations.set(leafLocations(res)),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.loadFailed.set(false);
    this.stockService.getBalance(this.locationId()).subscribe({
      next: (res) => {
        this.balances.set(res);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Failed to load stock balance', err);
        this.balances.set([]);
        this.loadFailed.set(true);
        this.isLoading.set(false);
      }
    });
  }

  onLocationChange(value: string | number | null): void {
    this.locationId.set(value ? Number(value) : null);
    this.load();
  }

  // Products carry both names; show the one matching the UI language.
  productName(row: StockBalance): string {
    const name = this.language.current() === 'ar'
      ? row.productNameAr || row.productNameEn
      : row.productNameEn || row.productNameAr;
    return name ?? String(row.itemId);
  }
}
