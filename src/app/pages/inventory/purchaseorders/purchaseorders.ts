import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Purchaseorderservice } from '../../../core/services/Inventory/purchaseorderservice';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { LanguageService } from '../../../core/i18n/languageservice';
import { PurchaseOrder, PurchaseOrderStatus } from '../../../shared/interfaces/purchase-order';
import { Supplier } from '../../../shared/interfaces/supplier';
import { ILocation } from '../../../shared/interfaces/location';
import { openPdf } from '../../../shared/utils/open-pdf';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe, SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { Pager } from '../../../shared/components/pager/pager';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { leafLocations } from '../../../shared/utils/entry-locations';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';

// Purchasing > Purchase orders: the orders, a page at a time, filtered by code, supplier, location, status and
// dates, with Open, Print and Receive beside each. New opens the order page (/purchaseorder/new).
@Component({
  selector: 'app-purchaseorders',
  imports: [ToolbarBack, PricePipe, DateInput, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe, Pager, CommonModule, FormsModule, RouterLink, TranslocoDirective],
  templateUrl: './purchaseorders.html',
})
export class Purchaseorders implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(Purchaseorderservice);
  private readonly supplierService = inject(Supplierservice);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  private readonly language = inject(LanguageService);
  private readonly route = inject(ActivatedRoute);

  // Purchasing > Imports > Import orders (/importorders): the same list, of the import orders
  readonly isImport = !!this.route.snapshot.data['isImport'];
  readonly orderPath = this.isImport ? '/importorder' : '/purchaseorder';
  readonly receivePath = this.isImport ? '/importreceiving' : '/receiving';

  readonly statusIds = [1, 2, 3, 4, 5];
  suppliers = signal<Supplier[]>([]);
  locations = signal<ILocation[]>([]);

  // Filters
  poCode = signal('');
  supplierId = signal<number | null>(null);
  locationId = signal<number | null>(null);
  statusId = signal<number | null>(null);
  dateFrom = signal('');
  dateTo = signal('');

  list = signal<PurchaseOrder[]>([]);
  loading = signal(false);
  page = signal(1);
  pageSize = signal(25);
  readonly rows = computed(() => this.list().slice((this.page() - 1) * this.pageSize(), this.page() * this.pageSize()));
  readonly total = computed(() => round3(this.list().filter(o => o.poStatusId !== PurchaseOrderStatus.Cancelled)
    .reduce((s, o) => s + (Number(o.totalCost) || 0), 0)));

  ngOnInit(): void {
    this.supplierService.getSuppliers().subscribe({
      next: (res: Supplier[]) => this.suppliers.set(res ?? []),
      error: (err: any) => console.error('Failed to load suppliers', err)
    });
    this.locationService.getAssigned().subscribe({
      next: (res) => this.locations.set(leafLocations(res)),
      error: (err) => console.error('Failed to load locations', err)
    });
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.page.set(1);
    this.service.purchaseOrderSearch({
      poCode: this.poCode().trim() || null,
      supplierId: this.supplierId(),
      locationId: this.locationId(),
      poStatusId: this.statusId(),
      dateFrom: this.dateFrom() || null,
      dateTo: this.dateTo() || null,
      isImport: this.isImport,
    }).subscribe({
      next: (list) => {
        this.loading.set(false);
        // The newest first
        this.list.set([...(list ?? [])].sort((a, b) => (b.poDate ?? '').localeCompare(a.poDate ?? '') || b.poId - a.poId));
      },
      error: (err) => { this.loading.set(false); this.showError(err); }
    });
  }

  clearFilters(): void {
    this.poCode.set('');
    this.supplierId.set(null);
    this.locationId.set(null);
    this.statusId.set(null);
    this.dateFrom.set('');
    this.dateTo.set('');
    this.load();
  }

  supplierName(id: number | null | undefined): string {
    return this.suppliers().find(s => s.supplierId === id)?.supplierName ?? '';
  }

  locationName(id: number | null | undefined): string {
    return this.locations().find(l => l.locationId === id)?.locationName ?? '';
  }

  // Approved or partially received: Receiving can take the rest
  canReceive(o: PurchaseOrder): boolean {
    return o.poStatusId === PurchaseOrderStatus.Approved || o.poStatusId === PurchaseOrderStatus.PartiallyReceived;
  }

  print(o: PurchaseOrder): void {
    openPdf(this.service.printPurchaseOrder(o.poId, this.language.current()), (err) => this.showError(err), this.transloco);
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
