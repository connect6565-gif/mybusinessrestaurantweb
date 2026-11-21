import { ActivatedRoute } from '@angular/router';
import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, FormArray, ReactiveFormsModule, FormControl, AbstractControl, ValidationErrors } from '@angular/forms';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { TransferStatusDto } from '../../../shared/dto/transfer-status-dto';
import { LocationDropdownDto } from '../../../shared/dto/location-dropdown-dto';
import { Transferservice } from '../../../core/services/Inventory/transferservice';
import { Productservice } from '../../../core/services/product/productservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { ProductDto } from '../../../shared/dto/product-dto';
import { DocumentStatus } from '../../../shared/interfaces/document-status';
import { Observable, forkJoin } from 'rxjs';
import { ImportRow, matchImportRows, saveBlob } from '../../../shared/utils/line-import';
import { openPdf } from '../../../shared/utils/open-pdf';
import { NonNegative } from '../../../shared/directives/non-negative';
import { LanguageService } from '../../../core/i18n/languageservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { LocationService } from '../../../core/services/location/locationservice';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { ILocation } from '../../../shared/interfaces/location';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { LotService } from '../../../core/services/Inventory/lotservice';
import { SerialPicker } from '../../../shared/components/serial-picker/serial-picker';
// Mirrors the backend check in TransferController: From and To must differ.
function differentLocationsValidator(group: AbstractControl): ValidationErrors | null {
  const from = group.get('fromLocationId')?.value;
  const to = group.get('toLocationId')?.value;
  return from != null && to != null && from === to ? { sameLocation: true } : null;
}

@Component({
  selector: 'app-transfer',
  standalone: true,
  imports: [ToolbarBack, Decimals, PricePipe, SearchSelect, SearchOptionsPipe, DateInput, CommonModule, ReactiveFormsModule, TranslocoDirective, NonNegative, SerialPicker],
  providers: [DatePipe],
  templateUrl: './transfer.html',
  styleUrl: './transfer.css',
})
export class Transfer implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly fb = inject(FormBuilder);
  private readonly transferService = inject(Transferservice);
  private readonly productService = inject(Productservice);
  private readonly userStateService = inject(UserStateService);
  private readonly datePipe = inject(DatePipe);
  private cdr = inject(ChangeDetectorRef);
  private readonly transloco = inject(TranslocoService);
  private readonly locationService = inject(LocationService);
  private readonly lotService = inject(LotService);
  private readonly route = inject(ActivatedRoute);

  // Locations the user is assigned to: the choices for the sending (From) location.
  // The destination (To) can be any location.
  assignedLocations = signal<ILocation[]>([]);

  products: ProductDto[] = [];
  filteredProducts: ProductDto[] = [];
  // Dynamic tracking control instance isolated for search UI interactions
  productSearchCtrl = new FormControl('');

  // Units available for each detail row, loaded per product from the API.
  private readonly rowUnits = new WeakMap<AbstractControl, ProductUnitDto[]>();

  transferForm!: FormGroup;

  // search
  showSearchModal = signal(false);
  transferSearchForm!: FormGroup;
  searchResults: any[] = [];

  // dropdowns
  transferStatus = signal<TransferStatusDto[]>([]);
  locations = signal<LocationDropdownDto[]>([]);

  ngOnInit(): void {
    this.lotService.trackedProducts().subscribe({
      next: (list) => this.serialIds.set(new Set((list ?? []).filter(x => x.trackSerials).map(x => x.productId))),
      error: (err) => console.error('Failed to load the tracked products', err)
    });
    this.loadProducts();
    this.getLocations();
    this.getTransferStatus();
    this.initForm();
    this.transferForm.get('transferStatusId')?.disable();
    // Opened from another page (the stocktaking's documents to post): ?id=12
    const openId = Number(this.route.snapshot.queryParamMap.get('id')) || 0;
    if (openId) this.loadSelectedTransfer({ transferId: openId });
    this.transferSearchForm = this.fb.group({
      transferCode: [''],
      fromLocationId: [null],
      toLocationId: [null],
      transferStatusId: [null],
      dateFrom: [''],
      dateTo: ['']
    });
  }

  getTransferStatus(): void {
    this.transferService.getTransferStatus().subscribe({
      next: (res) => {
        this.transferStatus.set(res);
      },
      error: (err) => {
        console.log('Failed to load transfer status', err);
      }
    });
  }

  getLocations(): void {
    this.locationService.getAssigned().subscribe({
      next: (res) => this.assignedLocations.set(res),
      error: (err) => console.log('Failed to load assigned locations', err)
    });
    this.transferService.getLocations().subscribe({
      next: (res) => {
        this.locations.set(res);
      },
      error: (err) => {
        console.log('Failed to load locations', err);
      }
    });
  }

  // The user's last-level locations, plus the sending location of the opened transfer when it is
  // not one of them (a transfer sent TO the user can be viewed, read-only).
  fromLocationOptions(): ILocation[] {
    const current = this.transferForm?.get('fromLocationId')?.value;
    const assigned = entryLocations(this.assignedLocations(), current);
    if (current && !assigned.some(l => l.locationId === current)) {
      const other = this.locations().find(l => l.locationId === current);
      if (other) return [...assigned, { ...other, locationStatusId: 1 } as ILocation];
    }
    return assigned;
  }

  // Receiving location: any last-level location (plus the opened transfer's own)
  toLocationOptions(): LocationDropdownDto[] {
    return entryLocations(this.locations(), this.transferForm?.get('toLocationId')?.value);
  }

  getLocationName(locationId: number | null | undefined): string {
    return this.locations().find(l => l.locationId === locationId)?.locationName ?? '';
  }

  private initForm(): void {
    this.transferForm = this.fb.group({
      transferId: [0],
      transferCode: [''],
      transferDate: [this.todayFormatted(), Validators.required],
      transferStatusId: [1, Validators.required], // 1 for Saved
      fromLocationId: [null, Validators.required],
      toLocationId: [null, Validators.required],
      totalCost: [0],
      totalSell: [0],
      transferDiscountPercent: [0, [Validators.min(0)]],
      transferDiscountAmount: [0],
      transferNote: [''],
      details: this.fb.array([], Validators.minLength(1))
    }, { validators: differentLocationsValidator });
    this.details.valueChanges.subscribe(() => {
      this.calculateTotals();
    });
    // The serials chosen were in stock at the other sending location
    this.transferForm.get('fromLocationId')?.valueChanges.subscribe(() =>
      this.details.controls.forEach(r => { if (this.lineSerials(r).length) r.get('serials')?.setValue([], { emitEvent: false }); }));
    // Start with one empty row
    this.addRow();
  }

  private todayFormatted(): string {
    return this.datePipe.transform(new Date(), 'dd-MM-yyyy') ?? '';
  }

  // Getter for easy access in template and code
  get details(): FormArray {
    return this.transferForm.get('details') as FormArray;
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

  private buildRow(detail: any = {}): FormGroup {
    return this.fb.group({
      itemId: [detail.itemId ?? null, Validators.required], // holds the selected Product's productId
      unitId: [detail.unitId ?? null, Validators.required],
      factor: [{ value: detail.factor || 1, disabled: true }, [Validators.required, Validators.min(0.01)]],
      quantity: [detail.quantity || 1, [Validators.required, Validators.min(0.01)]],
      itemCost: [{ value: detail.itemCost || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemSell: [{ value: detail.itemSell || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemDiscountPercent: [detail.itemDiscountPercent || 0, [Validators.min(0)]],
      itemDiscountAmount: [detail.itemDiscountAmount || 0, [Validators.min(0)]],
      itemTotalCost: [detail.itemTotalCost || 0],
      itemTotalSell: [detail.itemTotalSell || 0],
      itemCostDiscounted: [detail.itemCostDiscounted || 0],
      itemNetCost: [detail.itemNetCost || 0],
      itemNetSell: [detail.itemNetSell || 0],
      // A product tracked by serial: the serials of the units the line sends
      serials: [detail.serials ?? []]
    });
  }

  // ---- Lines imported from Excel: Barcode (or product code), Quantity, Discount % (the cost is the product's) ----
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
    this.transferService.importTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'transfer-import-ar.xlsx' : 'transfer-import.xlsx'),
      error: (err) => this.importError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importBusy.set(true);
    this.transferService.importRead(file).subscribe({
      next: (r) => {
        this.importBusy.set(false);
        this.importRows.set(matchImportRows(r.rows ?? [], this.products, {
          withFree: false, withCost: false, quantityRequired: true,
          why: (key, p) => this.transloco.translate('receiving.import.' + key, p),
        }));
      },
      error: (err) => { this.importBusy.set(false); this.importRows.set([]); this.importError(err); }
    });
  }

  // The matched rows onto the transfer at the product's cost: a product already on it (same unit) gets the quantity added
  addImported(): void {
    const rows = this.importOk();
    if (rows.length === 0 || !this.canEdit) return;
    const productIds = [...new Set(rows.map(r => r.product!.productId))];
    this.importBusy.set(true);
    forkJoin(productIds.map(id => this.productService.getProductUnits(id))).subscribe({
      next: (unitLists) => {
        this.importBusy.set(false);
        const unitsOf = new Map(productIds.map((id, i) => [id, unitLists[i] ?? []]));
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
            itemCost: unit.unitPurchasePrice, itemSell: unit.unitSell, itemDiscountPercent: r.discountPercent
          });
          this.details.push(row);
          this.rowUnits.set(row, units);
          this.recomputeRow(row);
          added++;
        }
        if (this.details.length === 0) this.addRow();
        this.calculateTotals();
        this.details.markAsDirty();
        this.transferForm.markAsDirty();
        this.importOpen.set(false);
        this.notice.say(this.transloco.translate('transfer.import.done', { added, merged }), 'success');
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
      this.details.at(0).reset(this.buildRow().getRawValue()); // Keep at least one row
    }
    this.details.markAsDirty();
  }

  // ---- Document status: 1 Saved, 2 Posted, 3 Cancelled ----

  private get currentId(): number {
    return Number(this.transferForm.get('transferId')?.value) || 0;
  }

  // A new (reset) form has no status yet, which behaves like Saved.
  private get currentStatusId(): number {
    return Number(this.transferForm.get('transferStatusId')?.value) || DocumentStatus.Saved;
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

  async postTransfer(): Promise<void> {
    if (!this.canPost) return;
    if (this.transferForm.dirty) {
      this.notice.say(this.transloco.translate('transfer.messages.saveBeforePost'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('transfer.messages.confirmPost')))) return;
    this.runStatusAction(this.transferService.postTransfer(this.currentId, this.currentUserId()), 'transfer.messages.posted');
  }

  async unpostTransfer(): Promise<void> {
    if (!this.canUnpost) return;
    if (!(await this.notice.ask(this.transloco.translate('transfer.messages.confirmUnpost'), { danger: true }))) return;
    this.runStatusAction(this.transferService.unpostTransfer(this.currentId, this.currentUserId()), 'transfer.messages.unposted');
  }

  async cancelTransfer(): Promise<void> {
    if (!this.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('transfer.messages.confirmCancel'), { danger: true }))) return;
    this.runStatusAction(this.transferService.cancelTransfer(this.currentId, this.currentUserId()), 'transfer.messages.cancelled');
  }

  // The PDF is printed in the language selected in the navbar.
  private readonly language = inject(LanguageService);

  get canPrint(): boolean {
    return this.currentId > 0;
  }

  // Prints the last saved version of the document, whatever its status.
  printTransfer(): void {
    if (!this.canPrint) return;
    openPdf(this.transferService.printTransfer(this.currentId, this.language.current()), (err) => this.handleApiError(err), this.transloco);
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
        this.loadSelectedTransfer({ transferId: id });
      },
      error: (err) => this.handleApiError(err)
    });
  }

  // Only a Saved document can be edited; Posted and Cancelled ones are read-only.
  private applyEditState(): void {
    this.transferForm.markAsPristine();
    if (this.canEdit) {
      this.transferForm.enable({ emitEvent: false });
      this.transferForm.get('transferStatusId')?.disable({ emitEvent: false });
      // Factor, cost and sell come from the product unit and are never typed in
      this.details.controls.forEach(row => ['factor', 'itemCost', 'itemSell'].forEach(name => row.get(name)?.disable({ emitEvent: false })));
    } else {
      this.transferForm.disable({ emitEvent: false });
    }
  }

  submit(): void {
    if (!this.canEdit) {
      this.notice.say(this.transloco.translate('transfer.messages.onlySavedEditable'), 'warning');
      return;
    }

    if (this.transferForm.hasError('sameLocation')) {
      this.notice.say(this.transloco.translate('transfer.messages.sameLocation'), 'warning');
      return;
    }

    if (this.transferForm.invalid) {
      console.error('--- Form Validation Failure Details ---');
      Object.keys(this.transferForm.controls).forEach(key => {
        const controlErrors = this.transferForm.get(key)?.errors;
        if (controlErrors != null) {
          console.error(`Field [${key}] is invalid. Error payload:`, controlErrors);
        }
      });
      this.transferForm.markAllAsTouched();
      this.notice.say(this.transloco.translate('messages.invalidFields'), 'warning');
      return; // Exit out safely
    }

    const over = this.details.controls.find(r => this.isSerialTracked(r) && this.lineSerials(r).length > this.lineUnits(r));
    if (over) {
      this.notice.say(this.transloco.translate('serials.picker.tooMany', { units: this.lineUnits(over) }) + ' (' + this.getProductDisplayName(over as FormGroup) + ')', 'warning');
      return;
    }

    const payload = { ...this.transferForm.getRawValue() };
    // The serials of the products tracked by serial (saving checks one per unit, except the units without a serial)
    payload.serials = (payload.details ?? []).filter((d: any) => this.serialIds().has(Number(d.itemId)))
      .flatMap((d: any) => ((d.serials ?? []) as string[]).map(serialNo => ({ itemId: Number(d.itemId), serialNo })));
    payload.details = (payload.details ?? []).map((d: any) => { const { serials, ...rest } = d; return rest; });
    // userId is always the current logged-in user (CreatedBy on insert, UpdatedBy on update)
    payload.userId = this.userStateService.currentUser()?.userId ?? '';
    const currentTransferId = Number(payload.transferId) || 0;
    payload.transferId = currentTransferId;
    payload.transferDate = this.toApiDate(payload.transferDate);

    payload.totalCost = parseFloat(payload.totalCost) || 0;
    payload.totalSell = parseFloat(payload.totalSell) || 0;
    payload.transferDiscountAmount = parseFloat(payload.transferDiscountAmount) || 0;

    if (currentTransferId === 0) {
      this.transferService.saveTransfer(payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('transfer.messages.saved', { code: res.transferCode }), 'success');
          this.resetValidationAndRefresh(res.transferId, res.transferCode);
        },
        error: (err) => {
          console.error('Full Error Object Details:', err);
          this.handleApiError(err);
        }
      });
    } else {
      this.transferService.updateTransfer(currentTransferId, payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('transfer.messages.updated'), 'success');
          this.transferForm.markAsPristine();
          this.transferForm.markAsUntouched();
          this.cdr.detectChanges();
        },
        error: (err) => this.handleApiError(err)
      });
    }
  }

  // Converts the displayed "dd-MM-yyyy" into a local "yyyy-MM-ddTHH:mm:ss" stamped with the current time.
  private toApiDate(displayDate: string): string {
    const dateParts = (displayDate || '').split(/[\/-]/); // ["16", "05", "2026"]
    // A year first (yyyy-MM-dd): turned round, so the year is never read as the day
    if (dateParts.length === 3 && dateParts[0].length === 4) dateParts.reverse();
    if (dateParts.length !== 3) {
      return displayDate;
    }
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const year = +dateParts[2];
    const month = pad(+dateParts[1]);
    const day = pad(+dateParts[0]);
    // Combines to: "2026-05-16T17:41:30"
    return `${year}-${month}-${day}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
  }

  createNewTransfer(): void {
    this.transferForm.reset({
      transferId: 0,
      transferCode: '',
      transferDate: this.todayFormatted(),
      transferStatusId: 1,
      fromLocationId: null,
      toLocationId: null,
      totalCost: 0,
      totalSell: 0,
      transferDiscountPercent: 0,
      transferDiscountAmount: 0,
      transferNote: ''
    });

    this.details.clear();
    this.addRow();

    this.productSearchCtrl.setValue('', { emitEvent: false });
    this.filteredProducts = [...this.products];
    this.applyEditState();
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
      this.transferForm.get('transferDate')?.setValue(formattedDate);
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

  // Sets the row's unit together with that unit's factor, cost and sell price.
  private applyUnit(rowForm: FormGroup, unit: ProductUnitDto): void {
    rowForm.patchValue({
      unitId: unit.unitId,
      factor: unit.unitFactor,
      itemCost: unit.unitPurchasePrice,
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
      const itemIdControl = rowForm.get('itemId');
      if (Number(itemIdControl?.value) !== matchedProduct.productId) rowForm.get('serials')?.setValue([], { emitEvent: false });
      if (itemIdControl) {
        itemIdControl.setValue(matchedProduct.productId);
        itemIdControl.updateValueAndValidity();
      }
      // Prefill this line's cost/sell from the product's own purchase / sell price.
      rowForm.patchValue({
        itemCost: matchedProduct.unitPurchasePrice,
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
    this.transferSearchForm.reset();
    this.searchResults = [];
  }

  executeSearch(): void {
    const criteria = this.transferSearchForm.value;

    this.transferService.transferSearch(criteria).subscribe({
      next: (results) => {
        this.searchResults = results;
        this.transferSearchForm.markAsTouched();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to retrieve matching transfer entries:', err);
      }
    });
  }

  loadSelectedTransfer(transferRecord: any): void {
    this.transferService.getTransferById(transferRecord.transferId).subscribe({
      next: (fullTransfer: any) => {
        this.transferForm.patchValue({
          transferId: fullTransfer.transferId,
          transferCode: fullTransfer.transferCode,
          // Keep the dd-MM-yyyy display format that submit() expects
          transferDate: fullTransfer.transferDate
            ? this.datePipe.transform(fullTransfer.transferDate, 'dd-MM-yyyy')
            : this.todayFormatted(),
          transferStatusId: fullTransfer.transferStatusId,
          fromLocationId: fullTransfer.fromLocationId,
          toLocationId: fullTransfer.toLocationId,
          transferDiscountPercent: fullTransfer.transferDiscountPercent,
          transferNote: fullTransfer.transferNote
        });

        const detailsArray = this.details;
        detailsArray.clear();

        if (fullTransfer.details && fullTransfer.details.length > 0) {
          fullTransfer.details.forEach((detail: any) => detailsArray.push(this.buildRow(detail)));
          this.spreadSerials(fullTransfer.serials ?? []);
          this.calculateTotals();
        } else {
          this.addRow();
        }

        // Populate each row's unit dropdown, keeping the saved unit and prices.
        this.details.controls.forEach(row => {
          const itemId = row.get('itemId')?.value;
          if (itemId) this.loadRowUnits(row as FormGroup, itemId, false);
        });

        this.applyEditState();
        this.cdr.detectChanges();
        this.closeSearchModal();
      },
      error: (err) => {
        console.error('Failed to load full transfer document data:', err);
      }
    });
  }

  // ---- Serials: a product tracked by serial chooses the units sent (the button beside Remove) ----
  readonly serialIds = signal(new Set<number>());
  readonly serialPicker = signal<{ row: number; productId: number; locationId: number; name: string; units: number; selected: string[]; taken: string[] } | null>(null);

  isSerialTracked(row: AbstractControl): boolean {
    return this.serialIds().has(Number(row.get('itemId')?.value));
  }

  // The base units the line sends: as many serials (fewer when the location has units without a serial)
  lineUnits(row: AbstractControl): number {
    return Math.ceil((Number(row.get('quantity')?.value) || 0) * (Number(row.get('factor')?.value) || 1) - 0.0005);
  }

  lineSerials(row: AbstractControl): string[] {
    return (row.get('serials')?.value as string[]) ?? [];
  }

  serialsDone(row: AbstractControl): boolean {
    return this.lineSerials(row).length === this.lineUnits(row);
  }

  openSerials(i: number): void {
    const row = this.details.at(i);
    const locationId = Number(this.transferForm.get('fromLocationId')?.value) || 0;
    if (!locationId) {
      this.notice.say(this.transloco.translate('transfer.messages.chooseFrom'), 'warning');
      return;
    }
    const itemId = Number(row.get('itemId')?.value);
    this.serialPicker.set({
      row: i, productId: itemId, locationId, name: this.getProductDisplayName(row as FormGroup), units: this.lineUnits(row),
      selected: this.lineSerials(row),
      taken: this.details.controls.filter((r, idx) => idx !== i && Number(r.get('itemId')?.value) === itemId).flatMap(r => this.lineSerials(r)),
    });
  }

  applySerials(serials: string[]): void {
    const p = this.serialPicker();
    if (!p) return;
    const row = this.details.at(p.row);
    row.get('serials')?.setValue(serials);
    row.markAsDirty();
    this.serialPicker.set(null);
  }

  // The serials of a loaded transfer (per product) shared out over its lines of that product
  private spreadSerials(serials: { itemId: number; serialNo: string }[]): void {
    const pool = new Map<number, string[]>();
    for (const s of serials) pool.set(s.itemId, [...(pool.get(s.itemId) ?? []), s.serialNo]);
    for (const row of this.details.controls) {
      const left = pool.get(Number(row.get('itemId')?.value));
      if (left?.length) row.get('serials')?.setValue(left.splice(0, this.lineUnits(row)), { emitEvent: false });
    }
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
  private calculateTotals(): void {
    this.details.controls.forEach(ctrl => this.recomputeRow(ctrl as FormGroup));

    const rows = this.details.value || [];
    const totalCost = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalCost) || 0), 0);
    const totalSell = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalSell) || 0), 0);
    const totalDiscount = rows.reduce((sum: number, r: any) => sum + (Number(r.itemDiscountAmount) || 0), 0);

    this.transferForm.patchValue({
      totalCost: +totalCost.toFixed(4),
      totalSell: +totalSell.toFixed(4),
      transferDiscountAmount: +totalDiscount.toFixed(4)
    }, { emitEvent: false });

    this.cdr.detectChanges();
  }

  private resetValidationAndRefresh(id: number, code: string): void {
    this.transferForm.markAsPristine();
    this.transferForm.markAsUntouched();
    this.transferForm.patchValue({
      transferId: id,
      transferCode: code
    });
    this.cdr.detectChanges();
  }

  private handleApiError(err: any): void {
    if (err.status === 403) return; // no permission / not the user's location: reported by the interceptor
    console.error('Operation failed', err);
    if (err.error && err.error.errors) {
      console.error('Validation Failures:', err.error.errors);
      this.notice.say(this.transloco.translate('messages.validationErrors') + '\n' + JSON.stringify(err.error.errors, null, 2), 'warning');
    } else {
      this.notice.say(err.error?.message || (typeof err.error === 'string' ? err.error : null) || this.transloco.translate('messages.unexpectedError'), 'error');
    }
  }
}
