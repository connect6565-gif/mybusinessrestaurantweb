import { ChangeDetectorRef, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, Validators, FormArray, ReactiveFormsModule, AbstractControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, forkJoin } from 'rxjs';
import { ImportRow, matchImportRows, saveBlob } from '../../../shared/utils/line-import';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Purchaseorderservice } from '../../../core/services/Inventory/purchaseorderservice';
import { Productservice } from '../../../core/services/product/productservice';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { ProductDto } from '../../../shared/dto/product-dto';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { PricingService, purchasePriceMap } from '../../../core/services/pricing/pricingservice';
import { Supplier } from '../../../shared/interfaces/supplier';
import { ILocation } from '../../../shared/interfaces/location';
import { PurchaseOrderStatus } from '../../../shared/interfaces/purchase-order';
import { NonNegative } from '../../../shared/directives/non-negative';
import { openPdf } from '../../../shared/utils/open-pdf';
import { LanguageService } from '../../../core/i18n/languageservice';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { Currency } from '../../../shared/interfaces/landed-cost';
import { DocumentCurrency } from '../../../shared/components/document-currency/document-currency';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe, SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { showApiProblems, showFormProblems } from '@shared/utils/form-problems';
// Local calendar date as yyyy-MM-dd (what <input type="date"> and the API use).
function isoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Purchasing > Purchase orders > an order:
//   /purchaseorder/new   a new order       /purchaseorder/:id   that order
// The toolbar: back to the list (Purchase orders, /purchaseorders), save, approve, unpost, cancel, print, receive, new.
@Component({
  selector: 'app-purchaseorder',
  imports: [DocumentCurrency, Decimals, PricePipe, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe, DateInput, CommonModule, ReactiveFormsModule, TranslocoDirective, NonNegative],
  templateUrl: './purchaseorder.html',
})
export class Purchaseorder implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly fb = inject(FormBuilder);
  private readonly poService = inject(Purchaseorderservice);
  private readonly productService = inject(Productservice);
  private readonly supplierService = inject(Supplierservice);
  private readonly locationService = inject(LocationService);
  private readonly userStateService = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly cdr = inject(ChangeDetectorRef);

  readonly statusIds = [1, 2, 3, 4, 5];

  products: ProductDto[] = [];
  filteredProducts: ProductDto[] = [];
  suppliers = signal<Supplier[]>([]);
  locations = signal<ILocation[]>([]);

  // Units available for each detail row, loaded per product from the API.
  private readonly rowUnits = new WeakMap<AbstractControl, ProductUnitDto[]>();

  poForm!: FormGroup;

  ngOnInit(): void {
    this.loadCurrencyCodes();
    this.productService.productGetAll().subscribe({
      next: (res) => {
        this.products = res;
        this.filteredProducts = [...res];
      },
      error: (err) => console.error('Failed to load products', err)
    });
    this.supplierService.getSuppliers().subscribe({
      next: (res: Supplier[]) => this.suppliers.set(res),
      error: (err: any) => console.error('Failed to load suppliers', err)
    });
    this.locationService.getAssigned().subscribe({
      next: (res) => this.locations.set(res),
      error: (err) => console.error('Failed to load locations', err)
    });

    this.initForm();
    // The purchase prices set at the chosen location (Location Prices) fill in the cost of new lines
    this.poForm.get('locationId')?.valueChanges.subscribe((id) => this.loadLocationPurchasePrices(id));
    // The order of the address (/purchaseorder/12), or a new one (/purchaseorder/new)
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.loadPurchaseOrder(id);
      else this.createNewPurchaseOrder();
    });
  }

  // Purchasing > Imports > Import order (/importorder/12): the same page for an import order (IPO numbers, its
  // currency and rate); a purchase order is local (the local currency)
  get isImport(): boolean {
    return !!this.route.snapshot.data['isImport'];
  }

  private get orderPath(): string {
    return this.isImport ? '/importorder' : '/purchaseorder';
  }

  // ---- Toolbar: the list, a new order (unsaved changes are lost on leaving: ask first) ----
  private async canLeave(): Promise<boolean> {
    return !(this.canEdit && this.poForm.dirty) || this.notice.confirm({
      title: this.transloco.translate('purchaseOrder.messages.discardTitle'),
      message: this.transloco.translate('purchaseOrder.messages.discardChanges'),
      okText: this.transloco.translate('purchaseOrder.messages.discardOk'),
    });
  }

  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate([this.isImport ? '/importorders' : '/purchaseorders']);
  }

  async newOrder(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate([this.orderPath + '/new']);
    else this.createNewPurchaseOrder();
  }

  private initForm(): void {
    this.poForm = this.fb.group({
      poId: [0],
      poCode: [''],
      poDate: [isoDate(new Date()), Validators.required],
      expectedDate: [''],
      poStatusId: [{ value: PurchaseOrderStatus.Saved, disabled: true }],
      supplierId: [null, Validators.required],
      locationId: [null, Validators.required],
      totalCost: [0],
      totalSell: [0],
      poDiscountPercent: [0, [Validators.min(0)]],
      poDiscountAmount: [0],
      poNote: [''],
      currencyId: [null as number | null],     // null: the local currency
      exchangeRate: [1],
      details: this.fb.array([], Validators.minLength(1))
    });
    this.details.valueChanges.subscribe(() => this.calculateTotals());
    this.addRow();
  }

  get details(): FormArray {
    return this.poForm.get('details') as FormArray;
  }

  private buildRow(detail: any = {}): FormGroup {
    return this.fb.group({
      itemId: [detail.itemId ?? null, Validators.required],
      unitId: [detail.unitId ?? null, Validators.required],
      factor: [{ value: detail.factor || 1, disabled: true }, [Validators.required, Validators.min(0.01)]],
      quantity: [detail.quantity || 1, [Validators.required, Validators.min(0.01)]],
      receivedQuantity: [{ value: detail.receivedQuantity || 0, disabled: true }],
      itemCost: [{ value: detail.itemCost || 0, disabled: !this.isForeign }, [Validators.required, Validators.min(0)]],
      itemSell: [{ value: detail.itemSell || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemDiscountPercent: [detail.itemDiscountPercent || 0, [Validators.min(0)]],
      itemDiscountAmount: [detail.itemDiscountAmount || 0, [Validators.min(0)]],
      itemTotalCost: [detail.itemTotalCost || 0],
      itemTotalSell: [detail.itemTotalSell || 0],
      itemCostDiscounted: [detail.itemCostDiscounted || 0],
      itemNetCost: [detail.itemNetCost || 0],
      itemNetSell: [detail.itemNetSell || 0]
    });
  }

  // ---- Lines imported from Excel: Barcode (or product code), Quantity, Unit cost, Discount % ----
  importOpen = signal(false);
  importBusy = signal(false);
  importFileName = signal<string | null>(null);
  importRows = signal<ImportRow[]>([]);
  readonly importOk = () => this.importRows().filter(r => !r.problem);
  readonly importProblems = () => this.importRows().filter(r => !!r.problem);

  openImport(): void {
    if (!this.canEdit) return;
    this.importRows.set([]);
    this.importFileName.set(null);
    this.importOpen.set(true);
  }

  downloadImportTemplate(lang: 'en' | 'ar'): void {
    this.poService.importTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'purchase-order-import-ar.xlsx' : 'purchase-order-import.xlsx'),
      error: (err) => this.importError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importBusy.set(true);
    this.poService.importRead(file).subscribe({
      next: (r) => {
        this.importBusy.set(false);
        // An order has no free quantities; every line needs a quantity
        this.importRows.set(matchImportRows(r.rows ?? [], this.products, {
          withFree: false, quantityRequired: true,
          why: (key, p) => this.transloco.translate('receiving.import.' + key, p),
        }));
      },
      error: (err) => { this.importBusy.set(false); this.importRows.set([]); this.importError(err); }
    });
  }

  // The matched rows onto the order: a product already on it (same unit) gets the quantity added
  addImported(): void {
    const rows = this.importOk();
    if (rows.length === 0 || !this.canEdit) return;
    const productIds = [...new Set(rows.map(r => r.product!.productId))];
    this.importBusy.set(true);
    forkJoin(productIds.map(id => this.productService.getProductUnits(id))).subscribe({
      next: (unitLists) => {
        this.importBusy.set(false);
        const unitsOf = new Map(productIds.map((id, i) => [id, unitLists[i] ?? []]));
        // The empty lines go: the imported ones take their place
        for (let i = this.details.length - 1; i >= 0; i--) if (!this.details.at(i).get('itemId')?.value) this.details.removeAt(i);
        let added = 0, merged = 0;
        for (const r of rows) {
          const units = unitsOf.get(r.product!.productId) ?? [];
          const unit = units.find(u => (u.unitBarcode ?? '').trim() === (r.product!.unitBarcode ?? '').trim())
            ?? units.find(u => u.unitFactor === 1) ?? units[0];
          if (!unit) continue;
          const existing = this.details.controls.find(c => c.get('itemId')?.value === r.product!.productId && c.get('unitId')?.value === unit.unitId) as FormGroup | undefined;
          if (existing) {
            existing.patchValue({ quantity: +(Number(existing.get('quantity')?.value || 0) + r.quantity).toFixed(4) }, { emitEvent: false });
            this.recomputeRow(existing);
            merged++;
            continue;
          }
          const row = this.buildRow({
            itemId: r.product!.productId, unitId: unit.unitId, factor: unit.unitFactor, quantity: r.quantity,
            itemCost: r.unitCost ?? this.docCost(this.purchasePriceOf(r.product!.productId, unit)), itemSell: unit.unitSell,
            itemDiscountPercent: r.discountPercent
          });
          this.details.push(row);
          this.rowUnits.set(row, units);
          this.recomputeRow(row);
          added++;
        }
        if (this.details.length === 0) this.addRow();
        this.calculateTotals();
        this.details.markAsDirty();
        this.poForm.markAsDirty();
        this.importOpen.set(false);
        this.notice.say(this.transloco.translate('purchaseOrder.import.done', { added, merged }), 'success');
        this.cdr.detectChanges();
      },
      error: (err) => { this.importBusy.set(false); this.importError(err); }
    });
  }

  private importError(err: any): void {
    if (err?.status === 403) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }

  addRow(): void {
    const row = this.buildRow();
    this.details.push(row);
    this.recomputeRow(row);
    this.details.markAsDirty();
  }

  removeRow(index: number): void {
    if (this.details.length > 1) {
      this.details.removeAt(index);
    } else {
      this.details.at(0).reset(this.buildRow().getRawValue());
    }
    this.details.markAsDirty();
  }

  // ---- Status: 1 Saved, 2 Approved, 3 Cancelled, 4 Partially Received, 5 Fully Received ----

  private get currentId(): number {
    return Number(this.poForm.get('poId')?.value) || 0;
  }

  get currentStatusId(): number {
    return Number(this.poForm.get('poStatusId')?.value) || PurchaseOrderStatus.Saved;
  }

  get canEdit(): boolean {
    return this.currentStatusId === PurchaseOrderStatus.Saved;
  }

  get canPost(): boolean {
    return this.currentId > 0 && this.canEdit;
  }

  // Only while nothing has been received (the API refuses otherwise)
  get canUnpost(): boolean {
    return this.currentId > 0 && this.currentStatusId === PurchaseOrderStatus.Approved;
  }

  get canCancel(): boolean {
    return this.currentId > 0 && this.canEdit;
  }

  get canReceive(): boolean {
    return this.currentId > 0 &&
      (this.currentStatusId === PurchaseOrderStatus.Approved || this.currentStatusId === PurchaseOrderStatus.PartiallyReceived);
  }

  async approvePurchaseOrder(): Promise<void> {
    if (!this.canPost) return;
    if (this.poForm.dirty) {
      this.notice.say(this.transloco.translate('purchaseOrder.messages.saveBeforePost'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('purchaseOrder.messages.confirmPost')))) return;
    this.runStatusAction(this.poService.approvePurchaseOrder(this.currentId, this.currentUserId()), 'purchaseOrder.messages.posted');
  }

  async unpostPurchaseOrder(): Promise<void> {
    if (!this.canUnpost) return;
    if (!(await this.notice.ask(this.transloco.translate('purchaseOrder.messages.confirmUnpost'), { danger: true }))) return;
    this.runStatusAction(this.poService.unpostPurchaseOrder(this.currentId, this.currentUserId()), 'purchaseOrder.messages.unposted');
  }

  async cancelPurchaseOrder(): Promise<void> {
    if (!this.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('purchaseOrder.messages.confirmCancel'), { danger: true }))) return;
    this.runStatusAction(this.poService.cancelPurchaseOrder(this.currentId, this.currentUserId()), 'purchaseOrder.messages.cancelled');
  }

  // The PDF is printed in the language selected in the navbar.
  private readonly language = inject(LanguageService);

  get canPrint(): boolean {
    return this.currentId > 0;
  }

  // Prints the last saved version of the order, whatever its status.
  printPurchaseOrder(): void {
    if (!this.canPrint) return;
    openPdf(this.poService.printPurchaseOrder(this.currentId, this.language.current()), (err) => this.handleApiError(err), this.transloco);
  }

  // Opens the Receiving page with this order's outstanding lines loaded
  receivePurchaseOrder(): void {
    if (!this.canReceive) return;
    this.router.navigate([this.isImport ? '/importreceiving' : '/receiving'], { queryParams: { poId: this.currentId } });
  }

  private currentUserId(): string {
    return this.userStateService.currentUser()?.userId ?? '';
  }

  private runStatusAction(request: Observable<any>, successKey: string): void {
    const id = this.currentId;
    request.subscribe({
      next: () => {
        this.notice.say(this.transloco.translate(successKey), 'success');
        this.loadPurchaseOrder(id);
      },
      error: (err) => this.handleApiError(err)
    });
  }

  // Only a Saved order can be edited; every other status is read-only.
  private applyEditState(): void {
    this.poForm.markAsPristine();
    if (this.canEdit) {
      this.poForm.enable({ emitEvent: false });
      this.poForm.get('poStatusId')?.disable({ emitEvent: false });
      // Factor, cost and sell come from the product unit; received is maintained by receivings
      this.details.controls.forEach(row => ['factor', 'itemCost', 'itemSell', 'receivedQuantity']
        .forEach(name => row.get(name)?.disable({ emitEvent: false })));
      this.applyCostEditable();
    } else {
      this.poForm.disable({ emitEvent: false });
    }
  }

  // Mirrors the API checks so the user sees the message before the round trip.
  private validateDetails(): string | null {
    const itemIds = this.details.getRawValue().map((r: any) => r.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
      return this.transloco.translate('purchaseOrder.messages.itemOnce');
    }
    return null;
  }

  submit(): void {
    if (!this.canEdit) {
      this.notice.say(this.transloco.translate('purchaseOrder.messages.onlySavedEditable'), 'warning');
      return;
    }
    if (this.poForm.invalid) {
      showFormProblems(this.notice, this.transloco, this.poForm);   // names each missing / wrong field and line
      return;
    }
    const detailsError = this.validateDetails();
    if (detailsError) {
      this.notice.say(detailsError, 'warning');
      return;
    }

    const payload = { ...this.poForm.getRawValue() };
    payload.userId = this.currentUserId();
    payload.poId = Number(payload.poId) || 0;
    payload.poStatusId = this.currentStatusId;
    payload.expectedDate = payload.expectedDate || null;
    payload.totalCost = Number(payload.totalCost) || 0;
    payload.totalSell = Number(payload.totalSell) || 0;
    payload.poDiscountAmount = Number(payload.poDiscountAmount) || 0;
    payload.currencyId = this.isImport ? Number(payload.currencyId) || null : null;   // a local order: the local currency
    payload.exchangeRate = payload.currencyId ? Number(payload.exchangeRate) || null : 1;
    payload.isImport = this.isImport;

    if (payload.poId === 0) {
      this.poService.savePurchaseOrder(payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('purchaseOrder.messages.saved', { code: res.poCode }), 'success');
          this.poForm.patchValue({ poId: res.poId, poCode: res.poCode });
          this.poForm.markAsPristine();
          this.cdr.detectChanges();
          // The order gets its own address (back / refresh open it again)
          this.router.navigate([this.orderPath, res.poId], { replaceUrl: true });
        },
        error: (err) => this.handleApiError(err)
      });
    } else {
      this.poService.updatePurchaseOrder(payload.poId, payload).subscribe({
        next: () => {
          this.notice.say(this.transloco.translate('purchaseOrder.messages.updated'), 'success');
          this.poForm.markAsPristine();
          this.cdr.detectChanges();
        },
        error: (err) => this.handleApiError(err)
      });
    }
  }

  createNewPurchaseOrder(): void {
    this.poForm.reset({
      poId: 0,
      poCode: '',
      poDate: isoDate(new Date()),
      expectedDate: '',
      poStatusId: PurchaseOrderStatus.Saved,
      supplierId: null,
      locationId: null,
      totalCost: 0,
      totalSell: 0,
      poDiscountPercent: 0,
      poDiscountAmount: 0,
      poNote: '',
      currencyId: null,
      exchangeRate: 1
    });
    this.details.clear();
    this.addRow();
    this.filteredProducts = [...this.products];
    this.applyEditState();
  }

  loadPurchaseOrder(id: number): void {
    this.poService.getPurchaseOrderById(id).subscribe({
      next: (po: any) => {
        // An import order opens on the import page, a local one on the purchase order page
        if (!!po.isImport !== this.isImport) {
          this.router.navigate([po.isImport ? '/importorder' : '/purchaseorder', po.poId], { replaceUrl: true });
          return;
        }
        this.poForm.patchValue({
          poId: po.poId,
          poCode: po.poCode,
          poDate: po.poDate ? String(po.poDate).split('T')[0] : isoDate(new Date()),
          expectedDate: po.expectedDate ? String(po.expectedDate).split('T')[0] : '',
          poStatusId: po.poStatusId,
          supplierId: po.supplierId,
          locationId: po.locationId,
          poDiscountPercent: po.poDiscountPercent,
          poNote: po.poNote,
          currencyId: po.currencyId ?? null,
          exchangeRate: po.exchangeRate ?? 1
        });

        this.details.clear();
        (po.details ?? []).forEach((detail: any) => this.details.push(this.buildRow(detail)));
        if (this.details.length === 0) this.addRow();
        this.calculateTotals();

        this.details.controls.forEach(row => {
          const itemId = row.get('itemId')?.value;
          if (itemId) this.loadRowUnits(row as FormGroup, itemId, false);
        });

        this.applyEditState();
        this.cdr.detectChanges();
      },
      error: (err) => this.handleApiError(err)
    });
  }

  // ---- Lines: product search and units (same behaviour as Receiving) ----

  getProductDisplayName(rowForm: FormGroup): string {
    const product = this.products.find(p => p.productId === rowForm.get('itemId')?.value);
    return product ? `${product.unitBarcode} - ${product.productName}` : '';
  }

  getRowUnits(row: AbstractControl): ProductUnitDto[] {
    return this.rowUnits.get(row) ?? [];
  }

  private loadRowUnits(rowForm: FormGroup, productId: number, applyDefault: boolean): void {
    this.productService.getProductUnits(productId).subscribe({
      next: (units) => {
        if (rowForm.get('itemId')?.value !== productId) return;
        this.rowUnits.set(rowForm, units);
        if (applyDefault && units.length > 0) {
          this.applyUnit(rowForm, units[0]);
        }
        this.cdr.detectChanges();
      },
      error: (err) => console.error('Failed to load product units', err)
    });
  }

  onUnitChange(row: AbstractControl): void {
    const rowForm = row as FormGroup;
    const unit = this.getRowUnits(rowForm).find(u => u.unitId === rowForm.get('unitId')?.value);
    if (unit) this.applyUnit(rowForm, unit);
  }


  // ---- Purchase prices of the location (Location Prices page); other units: the product's purchase price ----
  private readonly pricingService = inject(PricingService);
  private locationPurchasePrices = new Map<string, number>();

  private loadLocationPurchasePrices(locationId: number | null): void {
    this.locationPurchasePrices = new Map();
    if (!locationId) return;
    this.pricingService.locationPurchasePrices(locationId).subscribe({
      next: (rows) => this.locationPurchasePrices = purchasePriceMap(rows),
      error: (err) => console.error('Failed to load the location purchase prices', err)
    });
  }

  private purchasePriceOf(productId: number | null | undefined, unit: ProductUnitDto): number {
    return this.locationPurchasePrices.get(`${productId}:${unit.unitId}`) ?? unit.unitPurchasePrice;
  }

  // The unit with its factor, purchase price (at the location) and sell price
  private applyUnit(rowForm: FormGroup, unit: ProductUnitDto): void {
    rowForm.patchValue({
      unitId: unit.unitId,
      factor: unit.unitFactor,
      itemCost: this.docCost(this.purchasePriceOf(rowForm.get('itemId')?.value, unit)),
      itemSell: unit.unitSell
    }, { emitEvent: false });
    this.calculateTotals();
  }

  onProductSearch(event: Event, control: AbstractControl): void {
    const value = (event.target as HTMLInputElement).value;
    const query = value.toLowerCase().trim();
    const rowForm = control as FormGroup;

    const matched = this.products.find(p => `${p.unitBarcode} - ${p.productName}` === value);
    if (matched) {
      rowForm.get('itemId')?.setValue(matched.productId);
      rowForm.patchValue({ itemCost: this.docCost(matched.unitPurchasePrice), itemSell: matched.unitSell }, { emitEvent: false });
      rowForm.markAsDirty();
      this.recomputeRow(rowForm);
      this.loadRowUnits(rowForm, matched.productId, true);
      return;
    }

    if (!query) {
      this.rowUnits.delete(rowForm);
      rowForm.patchValue({ unitId: null }, { emitEvent: false });
      rowForm.get('itemId')?.setValue(null);
      this.filteredProducts = [...this.products];
      return;
    }

    this.filteredProducts = this.products.filter(p =>
      (p.unitBarcode && p.unitBarcode.toLowerCase().includes(query)) ||
      (p.extraBarcodes ?? '').toLowerCase().includes(query) ||
      (p.productName && p.productName.toLowerCase().includes(query)) ||
      (p.productCode && p.productCode.toLowerCase().includes(query)));
  }

  getSupplierName(id: number | null | undefined): string {
    return this.suppliers().find(s => s.supplierId === id)?.supplierName ?? '';
  }

  getLocationName(id: number | null | undefined): string {
    return this.locations().find(l => l.locationId === id)?.locationName ?? '';
  }

  // ---- Totals (same rules as Receiving) ----

  get totalCost(): number {
    return (this.details.value || []).reduce((sum: number, r: any) => sum + (Number(r.itemTotalCost) || 0), 0);
  }

  get totalSell(): number {
    return (this.details.value || []).reduce((sum: number, r: any) => sum + (Number(r.itemTotalSell) || 0), 0);
  }

  get totalDiscount(): number {
    return (this.details.value || []).reduce((sum: number, r: any) => sum + (Number(r.itemDiscountAmount) || 0), 0);
  }

  private recomputeRow(rowForm: FormGroup): void {
    const quantity = Number(rowForm.get('quantity')?.value) || 0;
    const itemCost = Number(rowForm.get('itemCost')?.value) || 0;
    const itemSell = Number(rowForm.get('itemSell')?.value) || 0;
    const discountPercent = Number(rowForm.get('itemDiscountPercent')?.value) || 0;

    const itemTotalCost = itemCost * quantity;
    const itemTotalSell = itemSell * quantity;
    const discountAmount = discountPercent > 0 ? itemTotalSell * (discountPercent / 100) : 0;
    const itemCostDiscounted = Math.max(itemTotalCost - discountAmount, 0);

    rowForm.patchValue({
      itemDiscountAmount: +discountAmount.toFixed(4),
      itemTotalCost: +itemTotalCost.toFixed(4),
      itemTotalSell: +itemTotalSell.toFixed(4),
      itemCostDiscounted: +itemCostDiscounted.toFixed(4),
      itemNetCost: +itemCostDiscounted.toFixed(4),
      itemNetSell: +Math.max(itemTotalSell - discountAmount, 0).toFixed(4)
    }, { emitEvent: false });
  }

  private calculateTotals(): void {
    this.details.controls.forEach(ctrl => this.recomputeRow(ctrl as FormGroup));
    this.poForm.patchValue({
      totalCost: +this.totalCost.toFixed(4),
      totalSell: +this.totalSell.toFixed(4),
      poDiscountAmount: +this.totalDiscount.toFixed(4)
    }, { emitEvent: false });
    this.cdr.detectChanges();
  }

  // The currency codes the page shows beside amounts: costs in the document's currency, sell prices in the local one
  private readonly landedCostService = inject(LandedCostService);
  private readonly currencyList = signal<Currency[]>([]);

  get costCurrency(): string {
    const id = Number(this.poForm?.get('currencyId')?.value) || null;
    const list = this.currencyList();
    return (id ? list.find(c => c.currencyId === id)?.currencyCode : null) ?? list.find(c => c.isBase)?.currencyCode ?? '';
  }

  get localCurrency(): string {
    return this.currencyList().find(c => c.isBase)?.currencyCode ?? '';
  }

  private loadCurrencyCodes(): void {
    this.landedCostService.allCurrencies().subscribe({ next: (l) => this.currencyList.set(l ?? []), error: () => { } });
  }

  // ---- Currency (app-document-currency): a foreign document's costs are in its currency and can be typed ----
  get isForeign(): boolean {
    return !!Number(this.poForm.get('currencyId')?.value);
  }

  private get rate(): number {
    return this.isForeign ? (Number(this.poForm.get('exchangeRate')?.value) || 1) : 1;
  }

  // A local price (the product's purchase price) in the document's currency
  private docCost(localPrice: number | null | undefined): number {
    const price = Number(localPrice) || 0;
    return this.isForeign ? +(price / this.rate).toFixed(4) : price;
  }

  // Another currency: the line costs keep their local value (cost x old rate / new rate)
  convertCosts(change: { from: number; to: number }): void {
    this.details.controls.forEach(row => {
      const cost = Number(row.get('itemCost')?.value) || 0;
      row.patchValue({ itemCost: +(cost * change.from / change.to).toFixed(4) }, { emitEvent: false });
    });
    this.applyCostEditable();
    this.calculateTotals();
  }

  // The cost is typed on a foreign document; else it comes from the product unit
  private applyCostEditable(): void {
    if (!this.canEdit) return;
    this.details.controls.forEach(row => {
      const c = row.get('itemCost');
      if (this.isForeign) c?.enable({ emitEvent: false }); else c?.disable({ emitEvent: false });
    });
  }

  private handleApiError(err: any): void {
    if (err.status === 403) return; // no permission / not the user's location: reported by the interceptor
    console.error('Operation failed', err);
    if (showApiProblems(this.notice, this.transloco, err)) {
      // the API's own message: what was refused and why
    } else {
      this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
    }
  }

  // The document's location dropdown: last-level locations (plus the document's own)
  locationOptions() {
    return entryLocations(this.locations(), this.poForm?.get('locationId')?.value);
  }
}
