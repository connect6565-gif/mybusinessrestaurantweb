import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { ReportHeader } from '../../../shared/components/ui/report-header/report-header';
import { Stockservice } from '../../../core/services/Inventory/stockservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Productservice } from '../../../core/services/product/productservice';
import { ILocation } from '../../../shared/interfaces/location';
import { ProductDto } from '../../../shared/dto/product-dto';
import { StockMovement, StockTransactionType } from '../../../shared/interfaces/stock-movement';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Local calendar date as yyyy-MM-dd (what <input type="date"> and the API expect).
function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

@Component({
  selector: 'app-productledger',
  imports: [ToolbarBack, PricePipe, SearchSelect, SearchOptionsPipe, DateInput, TranslocoDirective, DecimalPipe, DatePipe, ReportHeader],
  templateUrl: './productledger.html',
  styleUrl: './productledger.css',
})
export class Productledger implements OnInit {
  private readonly stockService = inject(Stockservice);
  private readonly locationService = inject(LocationService);
  private readonly productService = inject(Productservice);
  private readonly route = inject(ActivatedRoute);

  readonly transactionTypes: StockTransactionType[] = ['RCV', 'LCV', 'RTN', 'TRF', 'ADJ', 'PRD', 'POS', 'SRT', 'SIN', 'SIR'];

  locations = signal<ILocation[]>([]);
  products = signal<ProductDto[]>([]);

  // Criteria (defaults: the current month)
  locationId = signal<number | null>(null);
  productId = signal<number | null>(null);
  productQuery = signal('');
  dateFrom = signal(isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1)));
  dateTo = signal(isoDate(new Date()));
  transactionType = signal<StockTransactionType | null>(null);

  movements = signal<StockMovement[]>([]);
  // Criteria of the last successful search, shown in the printed header
  printed = signal<{ product: string; location: string; dateFrom: string | null; dateTo: string | null; type: StockTransactionType | null } | null>(null);
  printedAt = signal(new Date());
  isLoading = signal(false);
  loadFailed = signal(false);
  searched = signal(false);
  showRequired = signal(false);

  // Products whose barcode or name contain what was typed (for the datalist).
  readonly productOptions = computed(() => {
    const query = this.productQuery().trim().toLowerCase();
    const all = this.products();
    const matches = query
      ? all.filter(p => (p.unitBarcode ?? '').toLowerCase().includes(query) || (p.extraBarcodes ?? '').toLowerCase().includes(query) || (p.productName ?? '').toLowerCase().includes(query)
          || (p.productCode ?? '').toLowerCase().includes(query))
      : all;
    return matches.slice(0, 50);
  });

  // Balance before the first movement in the period, derived from its running balance.
  readonly opening = computed(() => {
    const first = this.movements()[0];
    if (!first) return null;
    const qty = first.qtyAfter - first.qtyIn + first.qtyOut;
    return { qty };
  });

  readonly closing = computed(() => {
    const rows = this.movements();
    const last = rows[rows.length - 1];
    return last ? { qty: last.qtyAfter, avgCost: last.avgCostAfter, value: last.valueAfter } : null;
  });

  readonly totalIn = computed(() => this.movements().reduce((sum, m) => sum + m.qtyIn, 0));
  readonly totalOut = computed(() => this.movements().reduce((sum, m) => sum + m.qtyOut, 0));

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (res) => this.locations.set(leafLocations(res)),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.productService.productGetAll().subscribe({
      next: (res) => {
        this.products.set(res);
        // Show the product picked through the URL once the list is known
        const product = res.find(p => p.productId === this.productId());
        if (product) this.productQuery.set(this.productLabel(product));
      },
      error: (err) => console.error('Failed to load products', err)
    });

    // Opened from Stock on Hand: /productledger?locationId=2&itemId=6
    const params = this.route.snapshot.queryParamMap;
    const locationId = Number(params.get('locationId')) || null;
    const itemId = Number(params.get('itemId')) || null;
    if (locationId && itemId) {
      this.locationId.set(locationId);
      this.productId.set(itemId);
      this.search();
    }
  }

  // Browser print of the results; the print stylesheet hides the criteria and navbar.
  print(): void {
    this.printedAt.set(new Date());
    setTimeout(() => window.print()); // let the header show the new time first
  }

  productLabel(product: ProductDto): string {
    return `${product.unitBarcode} - ${product.productName}`;
  }

  onLocationChange(value: string | number | null): void {
    this.locationId.set(value ? Number(value) : null);
  }

  onProductInput(value: string): void {
    this.productQuery.set(value);
    const product = this.products().find(p => this.productLabel(p) === value);
    this.productId.set(product ? product.productId : null);
  }

  onTypeChange(value: string): void {
    this.transactionType.set((value || null) as StockTransactionType | null);
  }

  search(): void {
    if (!this.locationId() || !this.productId()) {
      this.showRequired.set(true);
      return;
    }
    this.showRequired.set(false);
    this.isLoading.set(true);
    this.loadFailed.set(false);

    const criteria = {
      locationId: this.locationId(),
      itemId: this.productId(),
      transactionType: this.transactionType(),
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null
    };
    this.stockService.searchMovements(criteria).subscribe({
      next: (res) => {
        const product = this.products().find(p => p.productId === criteria.itemId);
        this.printed.set({
          product: product ? this.productLabel(product) : this.productQuery() || String(criteria.itemId),
          location: this.locations().find(l => l.locationId === criteria.locationId)?.locationName ?? String(criteria.locationId),
          dateFrom: criteria.dateFrom,
          dateTo: criteria.dateTo,
          type: criteria.transactionType
        });
        this.movements.set(res);
        this.searched.set(true);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Failed to load product ledger', err);
        this.movements.set([]);
        this.loadFailed.set(true);
        this.isLoading.set(false);
      }
    });
  }
}
