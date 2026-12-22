import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, FormArray, ReactiveFormsModule, FormControl, AbstractControl } from '@angular/forms';

// ASSUMPTION: these services already exist in your project with the same getAll() shape as
// Accountservice. Adjust the import paths/method names if yours dif
import { IItem } from '../../../shared/interfaces/iitem';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { PricingService, purchasePriceMap } from '../../../core/services/pricing/pricingservice';
import { ReceivingProductType, Settingsservice } from '../../../core/services/settings/settingsservice';
import { ISupplier } from '../../../shared/interfaces/isupplier';
import { PaymentType } from '../../../shared/interfaces/payment-type';
import { ReceivingType } from '../../../shared/interfaces/receiving-type';
import { ReceivingStatus } from '../../../shared/interfaces/receiving-status';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { Receivingservice } from '../../../core/services/Inventory/receivingservice';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { Productservice } from '../../../core/services/product/productservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { ILocation } from '../../../shared/interfaces/location';
import { Product } from '../../../shared/interfaces/product';
import { Supplier } from '../../../shared/interfaces/supplier';
import { ProductDto } from '../../../shared/dto/product-dto';
import { DocumentStatus } from '../../../shared/interfaces/document-status';
import { DocumentAttachments } from '../../../shared/components/document-attachments/document-attachments';
import { Observable } from 'rxjs';
import { openPdf } from '../../../shared/utils/open-pdf';
import { NonNegative } from '../../../shared/directives/non-negative';
import { LanguageService } from '../../../core/i18n/languageservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ActivatedRoute, Router } from '@angular/router';
import { Permission } from '../../../core/security/permissions';
import { LabelItemRequest } from '../barcodelabels/barcodelabels';
import { forkJoin, of, switchMap } from 'rxjs';
import { ImportRow, matchImportRows } from '../../../shared/utils/line-import';
import { Purchaseorderservice } from '../../../core/services/Inventory/purchaseorderservice';
import { PurchaseOrder } from '../../../shared/interfaces/purchase-order';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { LandedCostService } from '../../../core/services/purchasing/landedcostservice';
import { Currency } from '../../../shared/interfaces/landed-cost';
import { LotService } from '../../../core/services/Inventory/lotservice';
import { DocumentCurrency } from '../../../shared/components/document-currency/document-currency';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe, SearchOptionsPipe, sameOptions } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { showApiProblems, showFormProblems } from '@shared/utils/form-problems';
// ReceivingTypes lookup ids (fixed; the stored procedures rely on them)
const ReceivingTypeId = {
  Direct: 1,
  PurchaseOrder: 2
} as const;

// A line receives something: paid quantity, free quantity or both (the API checks the same)
function lineQuantityRequired(group: AbstractControl) {
  const paid = Number(group.get('quantity')?.value) || 0;
  const free = Number(group.get('freeQuantity')?.value) || 0;
  return paid + free > 0 ? null : { noQuantity: true };
}

// Purchase order statuses: Approved and Partially received are open for receiving
const PO_OPEN = [2, 4];
const PO_FULLY_RECEIVED = 5;

@Component({
  selector: 'app-receiving',
  imports: [DocumentCurrency, ToolbarBack, Decimals, PricePipe, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe, DateInput, CommonModule, ReactiveFormsModule, TranslocoDirective, NonNegative, DocumentAttachments],
  providers: [DatePipe],
  templateUrl: './receiving.html',
  styleUrl: './receiving.css',
})


export class Receiving implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly fb = inject(FormBuilder);
  private readonly receivingService = inject(Receivingservice);
  private readonly productService = inject(Productservice);
  private readonly locationService = inject(LocationService);
  private readonly supplierService = inject(Supplierservice);
  private readonly userStateService = inject(UserStateService);
  private readonly datePipe = inject(DatePipe);
  private cdr = inject(ChangeDetectorRef);
  private readonly transloco = inject(TranslocoService);
  private readonly poService = inject(Purchaseorderservice);
  private readonly route = inject(ActivatedRoute);

  // Purchase orders that can still be received, plus the order of the loaded
  // receiving when it is no longer open (e.g. fully received), so it can be shown.
  openPurchaseOrders = signal<PurchaseOrder[]>([]);
  private readonly shownPurchaseOrder = signal<PurchaseOrder | null>(null);

  products: ProductDto[] = [];
  // Units available for each detail row, loaded per product from the API.
  private readonly rowUnits = new WeakMap<AbstractControl, ProductUnitDto[]>();
  suppliers: Supplier[] = [];
  receivingForm!: FormGroup;
  filteredProducts: ProductDto[] = [];
  // Dynamic tracking control instance isolated for search UI interactions
  productSearchCtrl = new FormControl('');

  // search
  showSearchModal = signal(false);
  receivingSearchForm!: FormGroup;
  searchResults: any[] = [];

  // dropdowns
  locations = signal<ILocation[]>([]);
  paymentTypes = signal<PaymentType[]>([]);
  receivingTypes = signal<ReceivingType[]>([]);
  receivingStatus = signal<ReceivingStatus[]>([]);

  ngOnInit(): void {
    this.loadCurrencyCodes();
    this.lotService.trackedProducts().subscribe({
      next: (list) => {
        this.trackedIds.set(new Set((list ?? []).filter(x => x.trackLots).map(x => x.productId)));
        this.serialIds.set(new Set((list ?? []).filter(x => x.trackSerials).map(x => x.productId)));
      },
      error: () => { }
    });
    this.loadProducts();
    this.loadSuppliers();
    this.loadLocations();
    this.getPaymentTypes();
    this.getReceivingTypes();
    this.getReceivingStatus();
    this.initForm();
    // The purchase prices set at the chosen location (Location Prices) fill in the cost of new lines
    this.receivingForm.get('locationId')?.valueChanges.subscribe((id) => this.loadLocationPurchasePrices(id));
    this.receivingForm.get('receivingStatusId')?.disable();
    this.receivingSearchForm = this.fb.group({
      receivingCode: [''],
      supplierId: [null],
      receivingStatusId: [null],
      receivingTypeId: [null],
      dateFrom: [''],
      dateTo: ['']
    });

    this.loadOpenPurchaseOrders();
    // Opened from a purchase order (Receive button): /receiving?poId=5
    const poId = Number(this.route.snapshot.queryParamMap.get('poId')) || 0;
    if (poId) {
      this.loadFromPurchaseOrder(poId);
    }
    // Opened from another document (a landed cost): /receiving?id=12
    const id = Number(this.route.snapshot.queryParamMap.get('id')) || 0;
    if (id && !poId) {
      this.loadSelectedReceiving({ receivingId: id });
    }
  }

  // Purchasing > Imports > Import receiving (/importreceiving): the same page for import receivings (IRC numbers,
  // the import orders, its currency and rate); a receiving is local (the local currency, the local orders)
  get isImport(): boolean {
    return !!this.route.snapshot.data['isImport'];
  }

  // ---- Receiving against a purchase order ----

  loadOpenPurchaseOrders(): void {
    this.poService.getOpenPurchaseOrders(null, null, this.isImport).subscribe({
      next: (res) => this.openPurchaseOrders.set(res),
      error: (err) => console.error('Failed to load open purchase orders', err)
    });
  }

  get selectedPoId(): number | null {
    return Number(this.receivingForm.get('poId')?.value) || null;
  }

  // Open orders for the chosen supplier and location (all when none is chosen yet),
  // always including the order this receiving is already linked to.
  purchaseOrderOptions(): PurchaseOrder[] {
    const supplierId = this.receivingForm.get('supplierId')?.value;
    const locationId = this.receivingForm.get('locationId')?.value;
    const options = this.openPurchaseOrders().filter(po =>
      po.poId === this.selectedPoId ||
      ((!supplierId || po.supplierId === supplierId) && (!locationId || po.locationId === locationId)));
    const shown = this.shownPurchaseOrder();
    if (shown && shown.poId === this.selectedPoId && !options.some(po => po.poId === shown.poId)) {
      options.unshift(shown);
    }
    return options;
  }

  getSupplierName(id: number | null | undefined): string {
    return this.suppliers.find(s => s.supplierId === id)?.supplierName ?? '';
  }

  // The searchable order dropdown: "PO code - supplier code - supplier", searchable by all of them (and the
  // supplier's name in the other language). The same array while the orders are the same (it is asked on
  // every check; a new array each time is an NG0100 error in development).
  private lastPoOptions: SearchOption[] = [];
  purchaseOrderSearchOptions(): SearchOption[] {
    const options = this.purchaseOrderOptions().map(po => {
      const supplier = this.suppliers.find(s => s.supplierId === po.supplierId);
      const supplierText = [supplier?.supplierCode, supplier?.supplierName].filter(Boolean).join(' - ');
      return {
        id: po.poId,
        label: supplierText ? `${po.poCode} - ${supplierText}` : String(po.poCode ?? ''),
        searchText: `${supplier?.supplierNameEn ?? ''} ${supplier?.supplierNameAr ?? ''}`,
      };
    });
    if (sameOptions(options, this.lastPoOptions)) return this.lastPoOptions;
    this.lastPoOptions = options;
    return options;
  }

  // An order picked (null = none). Lines already entered are replaced by the order's, so ask first;
  // when not confirmed the dropdown shows the previous choice again.
  async onPurchaseOrderPicked(value: number | null, picker: SearchSelect): Promise<void> {
    const poId = Number(value) || null;
    if (!poId) {
      this.receivingForm.patchValue({ poId: null, receivingTypeId: ReceivingTypeId.Direct });
      this.receivingForm.markAsDirty();
      return;
    }
    const hasLines = this.details.getRawValue().some((row: any) => row.itemId);
    if (hasLines && !(await this.notice.ask(this.transloco.translate('receiving.messages.confirmLoadPo')))) {
      picker.writeValue(this.selectedPoId);
      return;
    }
    this.loadFromPurchaseOrder(poId, picker);
  }

  // Fills the receiving from the order: its supplier and location, and one line per
  // item still outstanding, in the order's unit and price. Quantities can then be lowered
  // for a partial delivery; the API refuses more than what is outstanding when posting.
  // An order that is not open for receiving (received in full, cancelled ...) is said so, not loaded.
  private loadFromPurchaseOrder(poId: number, picker?: SearchSelect): void {
    this.poService.getPurchaseOrderById(poId).pipe(
      switchMap(po => forkJoin({ po: of(po), lines: PO_OPEN.includes(po.poStatusId) ? this.poService.getOutstanding(poId) : of(null) }))
    ).subscribe({
      next: ({ po, lines }) => {
        if (!lines) {
          this.notice.say(this.transloco.translate(po.poStatusId === PO_FULLY_RECEIVED ? 'receiving.messages.poFullyReceived' : 'receiving.messages.poNotOpen',
            { code: po.poCode }), 'warning');
          picker?.writeValue(this.selectedPoId);
          this.loadOpenPurchaseOrders();
          if (!picker) this.setAddress(null);
          return;
        }
        this.shownPurchaseOrder.set(po);
        this.receivingForm.patchValue({
          poId: po.poId,
          receivingTypeId: ReceivingTypeId.PurchaseOrder,
          supplierId: po.supplierId,
          locationId: po.locationId,
          // The order's currency and rate (the rate can be changed to the day's)
          currencyId: po.currencyId ?? null,
          exchangeRate: po.exchangeRate ?? 1
        });

        this.details.clear();
        for (const line of lines) {
          const row = this.buildLine({
            itemId: line.itemId,
            unitId: line.unitId,
            factor: line.factor,
            quantity: +Number(line.outstandingQuantity).toFixed(4),
            freeQuantity: 0, // free units are not ordered; add them here if the supplier sent some
            itemCost: line.itemCost,
            itemSell: line.itemSell,
            itemDiscountPercent: line.itemDiscountPercent
          });
          this.details.push(row);
          this.loadRowUnits(row, line.itemId, false);
        }
        if (lines.length === 0) {
          this.addRow();
          this.notice.say(this.transloco.translate('receiving.messages.poNothingOutstanding'), 'warning');
        }

        this.calculateTotals();
        this.receivingForm.markAsDirty();
        this.cdr.detectChanges();
      },
      error: (err) => this.handleApiError(err)
    });
  }

  getPaymentTypes(): void {
    this.receivingService.getPaymentTypes().subscribe({
      next: (res) => {
        this.paymentTypes.set(res);
      },
      error: (err) => {
        console.log('Failed to load payment types', err);
      }
    });
  }

  getReceivingTypes(): void {
    this.receivingService.getReceivingTypes().subscribe({
      next: (res) => {
        this.receivingTypes.set(res);
      },
      error: (err) => {
        console.log('Failed to load receiving types', err);
      }
    });
  }

  getReceivingStatus(): void {
    this.receivingService.getReceivingStatus().subscribe({
      next: (res) => {
        this.receivingStatus.set(res);
      },
      error: (err) => {
        console.log('Failed to load receiving status', err);
      }
    });
  }

  private initForm(): void {
    const today = new Date();
    const formattedToday = this.datePipe.transform(today, 'dd-MM-yyyy');
    this.receivingForm = this.fb.group({
      receivingId: [0],
      receivingCode: [''],
      receivingDate: [formattedToday, Validators.required],
      receivingStatusId: [1, Validators.required], // 1 for Saved
      receivingTypeId: [0, Validators.required], // 0 = Select type (same as the New button)
      poId: [null],
      paymentTypeId: [1, Validators.required], // 1 for Cash
      supplierId: [null, Validators.required],
      locationId: [null, Validators.required],
      invoiceNumber: ['', [Validators.required, Validators.pattern(/\S/)]],   // the supplier's invoice number (required)
      totalCost: [0],
      totalSell: [0],
      receivingDiscountPercent: [0, [Validators.min(0)]],
      receivingDiscountAmount: [0],
      receivingNote: [''],
      currencyId: [null as number | null],     // null: the local currency (a receiving of a purchase order takes the order's)
      exchangeRate: [1],
      details: this.fb.array([], Validators.minLength(1))
    });
    this.details.valueChanges.subscribe(() => {
      this.calculateTotals();
    });
    // Start with one empty row (same as the New button)
    this.addRow();
  }

  // Getter for easy access in template and code
  get details(): FormArray {
    return this.receivingForm.get('details') as FormArray;
  }

  loadProducts(): void {
    this.productService.productGetAll().subscribe({
      next: (res: ProductDto[]) => {
        this.products = res;
        this.filteredProducts = [...this.products];
      },
      error: (err: any) => {
        console.log('Failed to load products', err);
      }
    });
  }

  loadLocations(): void {
    this.locationService.getAssigned().subscribe({
      next: (res: ILocation[]) => {
        this.locations.set(res);
      },
      error: (err: any) => {
        console.log('Failed to load locations', err);
      }
    });
  }

  loadSuppliers(): void {
    this.supplierService.getSuppliers().subscribe({
      next: (res: Supplier[]) => {
        this.suppliers = res;
      },
      error: (err: any) => {
        console.log('Failed to load suppliers', err);
      }
    });
  }

  // One detail line; factor, cost and sell come from the product unit and are not typed in.
  private buildLine(detail: any = {}): FormGroup {
    return this.fb.group({
      itemId: [detail.itemId ?? null, Validators.required], // holds the selected Product's productId
      unitId: [detail.unitId ?? null, Validators.required],
      factor: [{ value: detail.factor || 1, disabled: true }, [Validators.required, Validators.min(0.01)]],
      // Paid quantity may be 0 when the whole line is free; the row needs one of them (see below)
      quantity: [detail.quantity ?? 1, [Validators.required, Validators.min(0)]],
      // Free units: into stock with no cost, so they lower the average cost
      freeQuantity: [detail.freeQuantity || 0, [Validators.min(0)]],
      itemCost: [{ value: detail.itemCost || 0, disabled: !this.isForeign }, [Validators.required, Validators.min(0)]],
      itemSell: [{ value: detail.itemSell || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemDiscountPercent: [detail.itemDiscountPercent || 0, [Validators.min(0)]],
      itemDiscountAmount: [detail.itemDiscountAmount || 0, [Validators.min(0)]],
      itemTotalCost: [detail.itemTotalCost || 0],
      itemTotalSell: [detail.itemTotalSell || 0],
      itemCostDiscounted: [detail.itemCostDiscounted || 0],
      itemNetCost: [detail.itemNetCost || 0],
      itemNetSell: [detail.itemNetSell || 0],
      // A product tracked by lot: the lot no. (optional) and expiry date (required) of what the line brings in
      lotNo: [detail.lotNo ?? ''],
      expiryDate: [detail.expiryDate ? String(detail.expiryDate).substring(0, 10) : ''],
      // A product tracked by serial: one serial per unit received
      serials: [detail.serials ?? []]
    }, { validators: lineQuantityRequired });
  }

  addRow(): void {
    const row = this.buildLine();
    this.details.push(row);
    this.recomputeRow(row);
    this.details.markAsDirty();
  }

  removeRow(index: number): void {
    if (this.details.length > 1) {
      this.details.removeAt(index);
    } else {
      this.details.reset(); // Keep at least one row
    }
    this.details.markAsDirty();
  }

  // ---- Document status: 1 Saved, 2 Posted, 3 Cancelled ----

  private get currentId(): number {
    return Number(this.receivingForm.get('receivingId')?.value) || 0;
  }

  // The attachments panel: the saved receiving, locked once cancelled
  attachmentDocId(): number {
    return this.currentId;
  }

  attachmentsLocked(): boolean {
    return this.currentStatusId === DocumentStatus.Cancelled;
  }

  // A new (reset) form has no status yet, which behaves like Saved.
  private get currentStatusId(): number {
    return Number(this.receivingForm.get('receivingStatusId')?.value) || DocumentStatus.Saved;
  }

  get canEdit(): boolean {
    return this.currentStatusId === DocumentStatus.Saved;
  }

  get canPost(): boolean {
    return this.currentId > 0 && this.canEdit;
  }

  get canUnpost(): boolean {
    return this.currentId > 0 && this.currentStatusId === DocumentStatus.Posted;
  }

  get canCancel(): boolean {
    return this.currentId > 0 && this.canEdit;
  }

  async postReceiving(): Promise<void> {
    if (!this.canPost) return;
    if (!String(this.receivingForm.get('invoiceNumber')?.value ?? '').trim()) {
      this.receivingForm.get('invoiceNumber')?.markAsTouched();
      this.notice.say(this.transloco.translate('receiving.messages.invoiceNumberRequired'), 'warning');
      return;
    }
    if (this.receivingForm.dirty) {
      this.notice.say(this.transloco.translate('receiving.messages.saveBeforePost'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('receiving.messages.confirmPost')))) return;
    this.runStatusAction(this.receivingService.postReceiving(this.currentId, this.currentUserId()), 'receiving.messages.posted');
  }

  async unpostReceiving(): Promise<void> {
    if (!this.canUnpost) return;
    if (!(await this.notice.ask(this.transloco.translate('receiving.messages.confirmUnpost'), { danger: true }))) return;
    this.runStatusAction(this.receivingService.unpostReceiving(this.currentId, this.currentUserId()), 'receiving.messages.unposted');
  }

  async cancelReceiving(): Promise<void> {
    if (!this.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('receiving.messages.confirmCancel'), { danger: true }))) return;
    this.runStatusAction(this.receivingService.cancelReceiving(this.currentId, this.currentUserId()), 'receiving.messages.cancelled');
  }

  // The PDF is printed in the language selected in the navbar.
  private readonly language = inject(LanguageService);

  get canPrint(): boolean {
    return this.currentId > 0;
  }

  private readonly router = inject(Router);

  // Barcode labels of the received items (their own page and permission)
  get canPrintLabels(): boolean {
    return this.userStateService.hasPermission(Permission.BarcodeLabels);
  }

  get hasLabelLines(): boolean {
    return this.labelItems().length > 0;
  }

  // One label per unit received (paid + free), in the unit received; the lines on screen, saved or not
  private labelItems(): LabelItemRequest[] {
    return (this.details.getRawValue() as any[])
      .filter(l => l.itemId && l.unitId)
      .map(l => ({
        productId: Number(l.itemId),
        unitId: Number(l.unitId),
        copies: Math.ceil((Number(l.quantity) || 0) + (Number(l.freeQuantity) || 0))
      }))
      .filter(i => i.copies > 0);
  }

  // Opens Barcode Labels with these lines, to adjust the counts or the label size and print
  printLabels(): void {
    const labelItems = this.labelItems();
    if (labelItems.length === 0) return;
    this.router.navigate(['/barcodelabels'], { state: { labelItems } });
  }

  // Prints the last saved version of the document, whatever its status.
  printReceiving(): void {
    if (!this.canPrint) return;
    openPdf(this.receivingService.printReceiving(this.currentId, this.language.current()), (err) => this.handleApiError(err), this.transloco);
  }

  private currentUserId(): string {
    return this.userStateService.currentUser()?.userId ?? '';
  }

  // Shows the translated success message, then reloads the document so the new status shows.
  private runStatusAction(request: Observable<any>, successKey: string): void {
    const id = this.currentId;
    request.subscribe({
            next: () => {
        this.notice.say(this.transloco.translate(successKey), 'success');
        this.loadOpenPurchaseOrders(); // posting/unposting changes what is still open
        this.loadSelectedReceiving({ receivingId: id });
      },
      error: (err) => this.handleApiError(err)
    });
  }

  // Only a Saved document can be edited; Posted and Cancelled ones are read-only.
  private applyEditState(): void {
    this.receivingForm.markAsPristine();
    if (this.canEdit) {
      this.receivingForm.enable({ emitEvent: false });
      this.receivingForm.get('receivingStatusId')?.disable({ emitEvent: false });
      // Factor, cost and sell come from the product unit and are never typed in
      this.details.controls.forEach(row => ['factor', 'itemCost', 'itemSell'].forEach(name => row.get(name)?.disable({ emitEvent: false })));
      this.applyCostEditable();
    } else {
      this.receivingForm.disable({ emitEvent: false });
    }
  }

  submit(): void {
    if (!this.canEdit) {
      this.notice.say(this.transloco.translate('receiving.messages.onlySavedEditable'), 'warning');
      return;
    }

    // Type PO only with a linked order (the API forces type PO whenever an order is linked)
    if (this.receivingForm.get('receivingTypeId')?.value === ReceivingTypeId.PurchaseOrder && !this.selectedPoId) {
      this.notice.say(this.transloco.translate('receiving.messages.poTypeNeedsOrder'), 'warning');
      return;
    }
    if (this.selectedPoId) {
      this.receivingForm.patchValue({ receivingTypeId: ReceivingTypeId.PurchaseOrder });
    }
    // Everything missing in one message: the type, the supplier's invoice number and the form's own fields / lines
    const missing: string[] = [];
    if (!this.receivingForm.get('receivingTypeId')?.value) missing.push(this.transloco.translate('receiving.messages.selectType'));
    const invoice = this.receivingForm.get('invoiceNumber');
    if (!String(invoice?.value ?? '').trim() && !invoice?.invalid) missing.push(this.transloco.translate('receiving.messages.invoiceNumberRequired'));
    if (missing.length || this.receivingForm.invalid) {
      showFormProblems(this.notice, this.transloco, this.receivingForm, {}, missing);
      return;
    }

    const noExpiry = this.missingExpiry();
    if (noExpiry) {
      this.notice.say(this.transloco.translate('receiving.messages.expiryRequired', { product: noExpiry }), 'warning');
      return;
    }
    const noSerials = this.missingSerials();
    if (noSerials) {
      this.notice.say(this.transloco.translate('receiving.messages.serialsRequired', noSerials), 'warning');
      return;
    }
    const payload = { ...this.receivingForm.getRawValue() };
    // Lines of products not tracked by lot carry no lot
    payload.details = (payload.details ?? []).map((d: any) => this.trackedIds().has(Number(d.itemId))
      ? { ...d, lotNo: (d.lotNo ?? '').trim() || null, expiryDate: d.expiryDate || null }
      : { ...d, lotNo: null, expiryDate: null });
    // The serials of the products tracked by serial (posting checks there is one per unit)
    payload.serials = (payload.details ?? []).filter((d: any) => this.serialIds().has(Number(d.itemId)))
      .flatMap((d: any) => ((d.serials ?? []) as string[]).map(serialNo => ({ itemId: Number(d.itemId), serialNo })));
    payload.details = payload.details.map((d: any) => { const { serials, ...rest } = d; return rest; });
    // userId is always the current logged-in user (CreatedBy on insert, UpdatedBy on update)
    payload.userId = this.userStateService.currentUser()?.userId ?? '';
    const currentReceivingId = Number(payload.receivingId) || 0;
    const dateParts = payload.receivingDate.split(/[\/-]/); // ["16", "05", "2026"]
    // A year first (yyyy-MM-dd): turned round, so the year is never read as the day
    if (dateParts.length === 3 && dateParts[0].length === 4) dateParts.reverse();
    if (dateParts.length === 3) {
      const now = new Date();

      // Create a local date object matching the user's current exact time
      const localDate = new Date(
        +dateParts[2],          // Year
        +dateParts[1] - 1,      // Month (0-indexed)
        +dateParts[0],          // Day
        now.getHours(),
        now.getMinutes(),
        now.getSeconds(),
        now.getMilliseconds()
      );

      const year = localDate.getFullYear();
      const month = String(localDate.getMonth() + 1).padStart(2, '0');
      const day = String(localDate.getDate()).padStart(2, '0');
      const hours = String(localDate.getHours()).padStart(2, '0');
      const minutes = String(localDate.getMinutes()).padStart(2, '0');
      const seconds = String(localDate.getSeconds()).padStart(2, '0');

      // Combines to: "2026-05-16T17:41:30"
      payload.receivingDate = `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
    }

    payload.totalCost = parseFloat(payload.totalCost) || 0;
    payload.totalSell = parseFloat(payload.totalSell) || 0;
    payload.receivingDiscountAmount = parseFloat(payload.receivingDiscountAmount) || 0;
    payload.currencyId = this.isImport ? Number(payload.currencyId) || null : null;   // a local receiving: the local currency
    payload.exchangeRate = payload.currencyId ? Number(payload.exchangeRate) || null : 1;
    payload.isImport = this.isImport;

    if (currentReceivingId === 0) {
      this.receivingService.saveReceiving(payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('receiving.messages.saved', { code: res.receivingCode }), 'success');
          this.resetValidationAndRefresh(res.receivingId, res.receivingCode);
        },
        error: (err) => {
          console.error('Full Error Object Details:', err);
          this.handleApiError(err);
        }
      });
    } else {
      this.receivingService.updateReceiving(currentReceivingId, payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('receiving.messages.updated'), 'success');
          this.receivingForm.markAsPristine();
          this.receivingForm.markAsUntouched();
          this.cdr.detectChanges();
        },
        error: (err) => this.handleApiError(err)
      });
    }
  }

  // The address follows the document shown, so refreshing the page opens it again (and not the order it was made from)
  private setAddress(receivingId: number | null): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: receivingId ? { id: receivingId } : {}, replaceUrl: true });
  }

  createNewReceiving(): void {
    this.setAddress(null);
    // The starting values of a new receiving (an empty reset() would clear the date, status, payment type
    // and totals too); the type is "Select type" (0), to be chosen - saving refuses 0
    this.receivingForm.reset({
      receivingId: 0,
      receivingCode: '',
      receivingDate: this.datePipe.transform(new Date(), 'dd-MM-yyyy'),
      receivingStatusId: 1,       // Saved
      receivingTypeId: 0,         // Select type
      poId: null,
      paymentTypeId: 1,           // Cash
      supplierId: null,
      locationId: null,
      invoiceNumber: '',
      totalCost: 0,
      totalSell: 0,
      receivingDiscountPercent: 0,
      receivingDiscountAmount: 0,
      receivingNote: '',
      currencyId: null,
      exchangeRate: 1
    });
    this.shownPurchaseOrder.set(null);

    const detailsArray = this.details;
    detailsArray.clear();
    this.addRow();

    this.productSearchCtrl.setValue('', { emitEvent: false });
    this.filteredProducts = [...this.products];
    this.applyEditState();
  }

  // ---- Lines imported from Excel: Barcode (or product code), Quantity, Free quantity, Unit cost, Discount % ----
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
    this.receivingService.importTemplate(lang).subscribe({
      next: (blob) => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = lang === 'ar' ? 'receiving-import-ar.xlsx' : 'receiving-import.xlsx';
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      },
      error: (err) => this.handleApiError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importBusy.set(true);
    this.receivingService.importRead(file).subscribe({
      next: (r) => { this.importBusy.set(false); this.importRows.set(this.matchImport(r.rows ?? [])); },
      error: (err) => { this.importBusy.set(false); this.importRows.set([]); this.handleApiError(err); }
    });
  }

  // The rows matched to the products (shared/utils/line-import): free quantities, the receiving type's product types
  private matchImport(sheet: string[][]): ImportRow[] {
    return matchImportRows(sheet, this.products, {
      withFree: true, quantityRequired: false,
      refuse: (p) => this.productTypeRefusal(p),
      why: (key, p) => this.transloco.translate('receiving.import.' + key, p),
    });
  }

  // The matched rows onto the receiving: a product already on it (same unit) gets the quantity added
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
            existing.patchValue({
              quantity: +(Number(existing.get('quantity')?.value || 0) + r.quantity).toFixed(4),
              freeQuantity: +(Number(existing.get('freeQuantity')?.value || 0) + r.freeQuantity).toFixed(4)
            }, { emitEvent: false });
            this.recomputeRow(existing);
            merged++;
            continue;
          }
          const row = this.buildLine({
            itemId: r.product!.productId, unitId: unit.unitId, factor: unit.unitFactor,
            quantity: r.quantity, freeQuantity: r.freeQuantity,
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
        this.receivingForm.markAsDirty();
        this.importOpen.set(false);
        this.notice.say(this.transloco.translate('receiving.import.done', { added, merged }), 'success');
        this.cdr.detectChanges();
      },
      error: (err) => { this.importBusy.set(false); this.handleApiError(err); }
    });
  }

  getProductDisplayName(rowForm: FormGroup): string {
    const selectedId = rowForm.get('itemId')?.value;
    if (!selectedId) return '';

    const product = this.products.find(p => p.productId === selectedId);
    return product ? `${product.unitBarcode} - ${product.productName}` : '';
  }

  onDateSelected(event: any): void {
    const rawValue = event.target.value; // Returns "YYYY-MM-DD" from browser
    if (rawValue) {
      const selectedDate = new Date(rawValue);
      const formattedDate = this.datePipe.transform(selectedDate, 'dd-MM-yyyy');
      this.receivingForm.get('receivingDate')?.setValue(formattedDate);
    }
  }

  getRowUnits(row: AbstractControl): ProductUnitDto[] {
    return this.rowUnits.get(row) ?? [];
  }

  // Loads the selected product's units into the row's dropdown. When applyDefault is
  // true (a product was just picked), the first unit and its factor/prices are applied.
  private loadRowUnits(rowForm: FormGroup, productId: number, applyDefault: boolean): void {
    this.productService.getProductUnits(productId).subscribe({
      next: (units) => {
        // Ignore stale responses if the row's product changed while loading
        if (rowForm.get('itemId')?.value !== productId) return;
        this.rowUnits.set(rowForm, units);
        if (applyDefault && units.length > 0) {
          this.applyUnit(rowForm, units[0]);
        }
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to load product units', err);
      }
    });
  }

  onUnitChange(row: AbstractControl): void {
    const rowForm = row as FormGroup;
    const unitId = rowForm.get('unitId')?.value;
    const unit = this.getRowUnits(rowForm).find(u => u.unitId === unitId);
    if (unit) {
      this.applyUnit(rowForm, unit);
    }
  }


  // ---- The product types each receiving type accepts (Settings > Receiving; the database checks it on saving) ----
  private readonly settingsService = inject(Settingsservice);
  private receivingProductTypes: ReceivingProductType[] = [];
  private readonly loadReceivingProductTypes = this.settingsService.getReceivingProductTypes().subscribe({
    next: (rows) => this.receivingProductTypes = rows ?? [],
    error: (err) => console.error('Failed to load the product types of the receiving types', err)
  });

  // Why the product cannot be received in the chosen receiving type, or null (no type chosen yet: no check)
  private productTypeRefusal(product: ProductDto): string | null {
    const receivingTypeId = Number(this.receivingForm.get('receivingTypeId')?.value) || 0;
    if (!receivingTypeId || !product.productTypeId || this.receivingProductTypes.length === 0) return null;
    const row = this.receivingProductTypes.find(r => r.receivingTypeId === receivingTypeId && r.productTypeId === product.productTypeId);
    if (!row || row.allowed) return null;
    return this.transloco.translate('receiving.messages.productTypeNotAllowed',
      { name: product.productName, type: row.productTypeName ?? '', receiving: row.receivingTypeName ?? '' });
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

  // Sets the row's unit together with that unit's factor, purchase price (at the location) and sell price.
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
    const inputElement = event.target as HTMLInputElement;
    const value = inputElement.value;
    const query = value.toLowerCase().trim();

    const rowForm = control as FormGroup;

    const matchedProduct = this.products.find(product =>
      `${product.unitBarcode} - ${product.productName}` === value
    );

    if (matchedProduct) {
      // A product of a type this receiving type does not accept (Settings > Receiving) is refused
      const refusal = this.productTypeRefusal(matchedProduct);
      if (refusal) {
        this.notice.say(refusal, 'warning');
        inputElement.value = '';
        return;
      }
      const itemIdControl = rowForm.get('itemId');
      if (itemIdControl) {
        itemIdControl.setValue(matchedProduct.productId);
        itemIdControl.updateValueAndValidity();
      }
      // Prefill this line's cost/sell from the product's own purchase / sell price (the unit then applies the location's)
      rowForm.patchValue({
        itemCost: this.docCost(matchedProduct.unitPurchasePrice),
        itemSell: matchedProduct.unitSell
      }, { emitEvent: false });
      rowForm.markAsDirty(); // set programmatically, so the form would not notice otherwise
      this.recomputeRow(rowForm);
      this.loadRowUnits(rowForm, matchedProduct.productId, true);
      return;
    }

    if (!query) {
      this.rowUnits.delete(rowForm);
      rowForm.patchValue({ unitId: null }, { emitEvent: false });
      this.filteredProducts = [...this.products];
      const itemIdControl = rowForm.get('itemId');
      if (itemIdControl) {
        itemIdControl.setValue(null);
        itemIdControl.updateValueAndValidity();
      }
      return;
    }

    this.filteredProducts = this.products.filter(product =>
      (product.unitBarcode && product.unitBarcode.toLowerCase().includes(query)) ||
      (product.extraBarcodes ?? '').toLowerCase().includes(query) ||
      (product.productName && product.productName.toLowerCase().includes(query)) ||
      (product.productCode && product.productCode.toLowerCase().includes(query))
    );
  }

  openSearchModal(): void {
    this.showSearchModal.set(true);
  }

  closeSearchModal(): void {
    this.showSearchModal.set(false);
    this.receivingSearchForm.reset();
    this.searchResults = [];
  }

  executeSearch(): void {
    const criteria = { ...this.receivingSearchForm.value, isImport: this.isImport };

    this.receivingService.receivingSearch(criteria).subscribe({
      next: (results) => {
        this.searchResults = results;
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to retrieve matching receiving entries:', err);
      }
    });
  }

  loadSelectedReceiving(receiving: any): void {
    this.receivingService.getReceivingById(receiving.receivingId).subscribe({
      next: (fullReceiving: any) => {
        // An import receiving opens on the import page, a local one on the receiving page
        if (!!fullReceiving.isImport !== this.isImport) {
          this.router.navigate([fullReceiving.isImport ? '/importreceiving' : '/receiving'],
            { queryParams: { id: fullReceiving.receivingId }, replaceUrl: true });
          return;
        }
        this.setAddress(fullReceiving.receivingId);
        this.receivingForm.patchValue({
          receivingId: fullReceiving.receivingId,
          receivingCode: fullReceiving.receivingCode,
          // Keep the dd-MM-yyyy display format that submit() expects
          receivingDate: fullReceiving.receivingDate ? this.datePipe.transform(fullReceiving.receivingDate, 'dd-MM-yyyy') : '',
          receivingStatusId: fullReceiving.receivingStatusId,
          receivingTypeId: fullReceiving.receivingTypeId,
          poId: fullReceiving.poId,
          paymentTypeId: fullReceiving.paymentTypeId,
          supplierId: fullReceiving.supplierId,
          locationId: fullReceiving.locationId,
          invoiceNumber: fullReceiving.invoiceNumber,
          receivingDiscountPercent: fullReceiving.receivingDiscountPercent,
          receivingNote: fullReceiving.receivingNote,
          currencyId: fullReceiving.currencyId ?? null,
          exchangeRate: fullReceiving.exchangeRate ?? 1
        });

        const detailsArray = this.details;
        detailsArray.clear();

        if (fullReceiving.details && fullReceiving.details.length > 0) {
          fullReceiving.details.forEach((detail: any) => detailsArray.push(this.buildLine(detail)));
          this.spreadSerials(fullReceiving.serials ?? []);
        } else {
          this.addRow();
        }

        // Populate each row's unit dropdown, keeping the saved unit and prices.
        this.details.controls.forEach(row => {
          const itemId = row.get('itemId')?.value;
          if (itemId) this.loadRowUnits(row as FormGroup, itemId, false);
        });

        // Show the linked order even when it is no longer open for receiving
        this.shownPurchaseOrder.set(null);
        if (fullReceiving.poId && !this.openPurchaseOrders().some(po => po.poId === fullReceiving.poId)) {
          this.poService.getPurchaseOrderById(fullReceiving.poId).subscribe({
            next: (po) => this.shownPurchaseOrder.set(po),
            error: (err) => console.error('Failed to load the linked purchase order', err)
          });
        }

        this.applyEditState();
        this.cdr.detectChanges();
        this.closeSearchModal();
      },
      error: (err) => {
        console.error('Failed to load full receiving document data:', err);
      }
    });
  }

  get totalCost(): number {
    const details = this.details.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.itemTotalCost) || 0), 0);
  }

  get totalSell(): number {
    const details = this.details.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.itemTotalSell) || 0), 0);
  }

  get totalDiscount(): number {
    const details = this.details.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.itemDiscountAmount) || 0), 0);
  }

  // Cost per unit after free units: net cost / (paid + free); this is what goes into the average cost
  effectiveUnitCost(row: AbstractControl): number | null {
    const paid = Number(row.get('quantity')?.value) || 0;
    const free = Number(row.get('freeQuantity')?.value) || 0;
    if (free <= 0 || paid + free <= 0) return null;
    return (Number(row.get('itemNetCost')?.value) || 0) / (paid + free);
  }

  // Recomputes one row's extended amounts from its inputs.
  // Line totals are cost/sell x Quantity; the discount amount is derived from the
  // discount percent applied to the sell total.
  private recomputeRow(rowForm: FormGroup): void {
    const quantity = Number(rowForm.get('quantity')?.value) || 0;
    const itemCost = Number(rowForm.get('itemCost')?.value) || 0;
    const itemSell = Number(rowForm.get('itemSell')?.value) || 0;
    const discountPercent = Number(rowForm.get('itemDiscountPercent')?.value) || 0;

    const itemTotalCost = itemCost * quantity;
    const itemTotalSell = itemSell * quantity;
    const discountAmount = discountPercent > 0 ? itemTotalSell * (discountPercent / 100) : 0;

    const itemCostDiscounted = Math.max(itemTotalCost - discountAmount, 0);
    const itemNetCost = itemCostDiscounted;
    const itemNetSell = Math.max(itemTotalSell - discountAmount, 0);

    rowForm.patchValue({
      itemDiscountAmount: +discountAmount.toFixed(4),
      itemTotalCost: +itemTotalCost.toFixed(4),
      itemTotalSell: +itemTotalSell.toFixed(4),
      itemCostDiscounted: +itemCostDiscounted.toFixed(4),
      itemNetCost: +itemNetCost.toFixed(4),
      itemNetSell: +itemNetSell.toFixed(4)
    }, { emitEvent: false });
  }

  // Recomputes every row, then rolls the totals up to the header fields.
  // The currency codes the page shows beside amounts: costs in the document's currency, sell prices in the local one
  private readonly landedCostService = inject(LandedCostService);
  private readonly currencyList = signal<Currency[]>([]);

  get costCurrency(): string {
    const id = Number(this.receivingForm?.get('currencyId')?.value) || null;
    const list = this.currencyList();
    return (id ? list.find(c => c.currencyId === id)?.currencyCode : null) ?? list.find(c => c.isBase)?.currencyCode ?? '';
  }

  get localCurrency(): string {
    return this.currencyList().find(c => c.isBase)?.currencyCode ?? '';
  }

  private loadCurrencyCodes(): void {
    this.landedCostService.allCurrencies().subscribe({ next: (l) => this.currencyList.set(l ?? []), error: () => { } });
  }

  // ---- Lots: the products tracked by lot and expiry ask for them on their lines ----
  private readonly lotService = inject(LotService);
  readonly trackedIds = signal(new Set<number>());

  // The first serial product whose lines do not have one serial per unit, or null
  private missingSerials(): { product: string; units: number; count: number } | null {
    const byItem = new Map<number, { product: string; units: number; count: number }>();
    for (const row of this.details.controls) {
      if (!this.isSerialTracked(row)) continue;
      const id = Number(row.get('itemId')?.value);
      const e = byItem.get(id) ?? { product: this.getProductDisplayName(row as FormGroup) || '?', units: 0, count: 0 };
      e.units += this.lineUnits(row);
      e.count += this.lineSerials(row).length;
      byItem.set(id, e);
    }
    return [...byItem.values()].find(e => e.units !== e.count) ?? null;
  }

  // ---- The line's button beside Remove: its lot (lot no. + expiry) or its serials ----
  readonly lotDialog = signal<{ row: number; name: string; lotNo: string; expiryDate: string } | null>(null);

  openTracking(i: number): void {
    const row = this.details.at(i);
    if (this.isSerialTracked(row)) { this.openSerials(i); return; }
    this.lotDialog.set({
      row: i, name: this.getProductDisplayName(row as FormGroup),
      lotNo: String(row.get('lotNo')?.value ?? ''), expiryDate: String(row.get('expiryDate')?.value ?? ''),
    });
  }

  applyLot(): void {
    const d = this.lotDialog();
    if (!d) return;
    if (!d.expiryDate) {
      this.notice.say(this.transloco.translate('receiving.messages.expiryRequired', { product: d.name }), 'warning');
      return;
    }
    const row = this.details.at(d.row);
    row.patchValue({ lotNo: d.lotNo.trim(), expiryDate: d.expiryDate });
    row.markAsDirty();
    this.lotDialog.set(null);
  }

  // Complete: a lot line has its expiry date, a serial line one serial per unit
  trackingDone(row: AbstractControl): boolean {
    if (this.isSerialTracked(row)) return this.lineSerials(row).length === this.lineUnits(row);
    return !!row.get('expiryDate')?.value;
  }

  trackingTitle(row: AbstractControl): string {
    if (this.isSerialTracked(row)) {
      return this.transloco.translate('serials.count', { count: this.lineSerials(row).length, units: this.lineUnits(row) });
    }
    const lot = String(row.get('lotNo')?.value ?? '').trim();
    const exp = String(row.get('expiryDate')?.value ?? '');
    return exp ? this.transloco.translate('lots.summary', { lot: lot || '—', expiry: exp }) : this.transloco.translate('lots.missing');
  }

  isTracked(row: AbstractControl): boolean {
    return this.trackedIds().has(Number(row.get('itemId')?.value));
  }

  // The first tracked line without its expiry date (its product's name), or null
  private missingExpiry(): string | null {
    for (const row of this.details.controls) {
      if (this.isTracked(row) && !row.get('expiryDate')?.value) {
        return this.getProductDisplayName(row as FormGroup) || '?';
      }
    }
    return null;
  }

  // ---- Serials: the products tracked by serial need one per unit received ----
  readonly serialIds = signal(new Set<number>());
  readonly serialDialog = signal<{ row: number; name: string; units: number; text: string } | null>(null);

  isSerialTracked(row: AbstractControl): boolean {
    return this.serialIds().has(Number(row.get('itemId')?.value));
  }

  // The units the line brings in (paid + free, in base units): as many serials
  lineUnits(row: AbstractControl): number {
    return Math.round(((Number(row.get('quantity')?.value) || 0) + (Number(row.get('freeQuantity')?.value) || 0)) * (Number(row.get('factor')?.value) || 1));
  }

  lineSerials(row: AbstractControl): string[] {
    return (row.get('serials')?.value as string[]) ?? [];
  }

  openSerials(i: number): void {
    const row = this.details.at(i);
    this.serialDialog.set({ row: i, name: this.getProductDisplayName(row as FormGroup), units: this.lineUnits(row), text: this.lineSerials(row).join('\n') });
  }

  // One serial per line (scanned or typed); the same serial once
  dialogSerials(text: string): string[] {
    return [...new Set(text.split(/[\r\n,;\t]+/).map(s => s.trim()).filter(s => !!s))];
  }

  applySerials(): void {
    const d = this.serialDialog();
    if (!d) return;
    const serials = this.dialogSerials(d.text);
    // Not on another line of this receiving
    const others = new Set(this.details.controls.filter((_, idx) => idx !== d.row).flatMap(r => this.lineSerials(r)));
    const twice = serials.find(s => others.has(s));
    if (twice) {
      this.notice.say(this.transloco.translate('serials.onOtherLine', { serial: twice }), 'warning');
      return;
    }
    const row = this.details.at(d.row);
    row.get('serials')?.setValue(serials);
    row.markAsDirty();
    this.serialDialog.set(null);
  }

  // The serials of a loaded receiving (per product) shared out over its lines of that product
  private spreadSerials(serials: { itemId: number; serialNo: string }[]): void {
    const pool = new Map<number, string[]>();
    for (const s of serials ?? []) pool.set(s.itemId, [...(pool.get(s.itemId) ?? []), s.serialNo]);
    for (const row of this.details.controls) {
      const list = pool.get(Number(row.get('itemId')?.value));
      if (!list?.length) continue;
      row.get('serials')?.setValue(list.splice(0, this.lineUnits(row)), { emitEvent: false });
    }
    // What is left (more serials than units) stays on the product's last line
    for (const [itemId, rest] of pool) {
      if (!rest.length) continue;
      const rows = this.details.controls.filter(r => Number(r.get('itemId')?.value) === itemId);
      const last = rows[rows.length - 1];
      if (last) last.get('serials')?.setValue([...this.lineSerials(last), ...rest], { emitEvent: false });
    }
  }

  // ---- Currency (app-document-currency): a foreign document's costs are in its currency and can be typed ----
  get isForeign(): boolean {
    return !!Number(this.receivingForm.get('currencyId')?.value);
  }

  private get rate(): number {
    return this.isForeign ? (Number(this.receivingForm.get('exchangeRate')?.value) || 1) : 1;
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

  private calculateTotals(): void {
    this.details.controls.forEach(ctrl => this.recomputeRow(ctrl as FormGroup));

    const rows = this.details.value || [];
    const totalCost = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalCost) || 0), 0);
    const totalSell = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalSell) || 0), 0);
    const totalDiscount = rows.reduce((sum: number, r: any) => sum + (Number(r.itemDiscountAmount) || 0), 0);

    this.receivingForm.patchValue({
      totalCost: +totalCost.toFixed(4),
      totalSell: +totalSell.toFixed(4),
      receivingDiscountAmount: +totalDiscount.toFixed(4)
    }, { emitEvent: false });

    this.cdr.detectChanges();
  }

  private resetValidationAndRefresh(id: number, code: string): void {
    this.setAddress(id);
    this.receivingForm.markAsPristine();
    this.receivingForm.markAsUntouched();
    this.receivingForm.patchValue({
      receivingId: id,
      receivingCode: code
    });
    this.cdr.detectChanges();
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
    return entryLocations(this.locations(), this.receivingForm?.get('locationId')?.value);
  }
}








