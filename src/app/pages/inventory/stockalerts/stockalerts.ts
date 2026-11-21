import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ReportHeader } from '../../../shared/components/ui/report-header/report-header';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { LocationService } from '../../../core/services/location/locationservice';
import { Categoryservice } from '../../../core/services/category/categoryservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Permission } from '../../../core/security/permissions';
import { ILocation } from '../../../shared/interfaces/location';
import { Category } from '../../../shared/interfaces/category';
import { STOCK_ALERT_TYPES, StockAlert, StockAlertService, StockAlertType } from '../../../core/services/Inventory/stockalertservice';

// Inventory > Stock alerts: what needs attention at the user's locations, most serious first - negative and out of
// stock, lots expired, low stock (at or below the reorder level, with what to order up to the most to keep), lots
// expiring soon and overstock. The reorder level and the most to keep are set on the product screen > Locations;
// the expiry window and the daily e-mail in Settings > Stock alerts. ?type= opens one kind (the navbar bell).
@Component({
  selector: 'app-stockalerts',
  imports: [ToolbarBack, ReportHeader, SearchSelect, SearchOptionsPipe, PricePipe, TranslocoDirective, DecimalPipe, DatePipe, RouterLink],
  templateUrl: './stockalerts.html',
})
export class StockAlerts implements OnInit {
  private readonly service = inject(StockAlertService);
  private readonly locationService = inject(LocationService);
  private readonly categoryService = inject(Categoryservice);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly userState = inject(UserStateService);

  readonly types = STOCK_ALERT_TYPES;
  // The colour and icon of each kind (the tabs and the section headings)
  readonly tone: Record<StockAlertType, { text: string; bg: string; icon: string }> = {
    NEGATIVE: { text: 'text-red-700', bg: 'bg-red-50 border-red-300', icon: 'fa-circle-minus' },
    OUT: { text: 'text-red-600', bg: 'bg-red-50 border-red-200', icon: 'fa-box-open' },
    EXPIRED: { text: 'text-rose-800', bg: 'bg-rose-50 border-rose-300', icon: 'fa-calendar-xmark' },
    LOW: { text: 'text-amber-700', bg: 'bg-amber-50 border-amber-300', icon: 'fa-arrow-trend-down' },
    EXPIRING: { text: 'text-orange-700', bg: 'bg-orange-50 border-orange-300', icon: 'fa-hourglass-half' },
    OVER: { text: 'text-blue-700', bg: 'bg-blue-50 border-blue-300', icon: 'fa-boxes-stacked' },
  };
  readonly canLedger = computed(() => this.userState.hasPermission(Permission.ProductLedger));
  readonly canSettings = computed(() => this.userState.hasPermission(Permission.Settings));

  locations = signal<ILocation[]>([]);
  categories = signal<Category[]>([]);
  alerts = signal<StockAlert[]>([]);
  isLoading = signal(false);
  loadFailed = signal(false);

  // Filters: the location and the category are applied by the API, the type and the search in the browser
  type = signal<StockAlertType | null>(null);
  locationId = signal<number | null>(null);
  categoryId = signal<number | null>(null);
  searchText = signal('');

  readonly counts = computed(() => {
    const counts = new Map<StockAlertType, number>();
    for (const a of this.searched()) counts.set(a.alertType, (counts.get(a.alertType) ?? 0) + 1);
    return counts;
  });

  private readonly searched = computed(() => {
    const q = this.searchText().trim().toLowerCase();
    if (!q) return this.alerts();
    return this.alerts().filter(a =>
      (a.productCode ?? '').toLowerCase().includes(q) || String(a.productId) === q ||
      (a.productNameEn ?? '').toLowerCase().includes(q) || (a.productNameAr ?? '').toLowerCase().includes(q) ||
      (a.lotNo ?? '').toLowerCase().includes(q));
  });

  readonly filtered = computed(() => {
    const type = this.type();
    return type ? this.searched().filter(a => a.alertType === type) : this.searched();
  });

  // One section per alert type, most serious first
  readonly groups = computed(() => this.types
    .map(type => ({ type, rows: this.filtered().filter(a => a.alertType === type) }))
    .filter(g => g.rows.length > 0));

  readonly selectedLocationName = computed(() => this.locations().find(l => l.locationId === this.locationId())?.locationName ?? '');
  readonly selectedCategoryName = computed(() => this.categories().find(c => c.categoryId === this.categoryId())?.categoryName ?? '');

  printedAt = signal(new Date());

  ngOnInit(): void {
    const type = this.route.snapshot.queryParamMap.get('type')?.toUpperCase() as StockAlertType | undefined;
    if (type && this.types.includes(type)) this.type.set(type);
    this.locationService.getAssigned().subscribe({ next: (res) => this.locations.set(leafLocations(res)), error: () => {} });
    this.categoryService.getAll().subscribe({ next: (res) => this.categories.set(res), error: () => {} });
    this.load();
  }

  load(): void {
    this.isLoading.set(true);
    this.loadFailed.set(false);
    this.service.alerts(null, this.locationId(), this.categoryId()).subscribe({
      next: (res) => { this.alerts.set(res); this.isLoading.set(false); },
      error: () => { this.alerts.set([]); this.loadFailed.set(true); this.isLoading.set(false); }
    });
  }

  setType(type: StockAlertType | null): void {
    this.type.set(type);
    this.router.navigate([], { relativeTo: this.route, queryParams: { type: type ?? null }, replaceUrl: true });
  }

  onLocationChange(value: string | number | null): void {
    this.locationId.set(value ? Number(value) : null);
    this.load();
  }

  onCategoryChange(value: string | number | null): void {
    this.categoryId.set(value ? Number(value) : null);
    this.load();
  }

  print(): void {
    this.printedAt.set(new Date());
    setTimeout(() => window.print());
  }

  name(en: string | null, ar: string | null): string {
    return (this.language.current() === 'ar' ? (ar || en) : (en || ar)) ?? '';
  }

  isLotType(type: StockAlertType): boolean {
    return type === 'EXPIRED' || type === 'EXPIRING';
  }
}
