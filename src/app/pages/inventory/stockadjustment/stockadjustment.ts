import { ActivatedRoute } from '@angular/router';
import { ChangeDetectorRef, Component, inject, OnInit, signal } from '@angular/core';
import { entryLocations } from '../../../shared/utils/entry-locations';
import { CommonModule, DatePipe } from '@angular/common';
import { FormBuilder, FormGroup, Validators, FormArray, ReactiveFormsModule, FormControl, AbstractControl } from '@angular/forms';
import { ProductUnitDto } from '../../../shared/dto/product-unit-dto';
import { AdjustmentStatusDto } from '../../../shared/dto/adjustment-status-dto';
import { AdjustmentReasonDto } from '../../../shared/dto/adjustment-reason-dto';
import { LocationDropdownDto } from '../../../shared/dto/location-dropdown-dto';
import { Stockadjustmentservice } from '../../../core/services/Inventory/stockadjustmentservice';
import { Productservice } from '../../../core/services/product/productservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { ProductDto } from '../../../shared/dto/product-dto';
import { DocumentStatus } from '../../../shared/interfaces/document-status';
import { Observable, forkJoin, of } from 'rxjs';
import { AdjustImportRow, matchAdjustmentRows, saveBlob } from '../../../shared/utils/line-import';
import { Stockservice } from '../../../core/services/Inventory/stockservice';
import { openPdf } from '../../../shared/utils/open-pdf';
import { NonNegative } from '../../../shared/directives/non-negative';
import { LanguageService } from '../../../core/i18n/languageservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { LotService } from '../../../core/services/Inventory/lotservice';
import { SerialPicker } from '../../../shared/components/serial-picker/serial-picker';
@Component({
  selector: 'app-stockadjustment',
  standalone: true,
  imports: [ToolbarBack, Decimals, PricePipe, SearchSelect, SearchOptionsPipe, DateInput, CommonModule, ReactiveFormsModule, TranslocoDirective, NonNegative, SerialPicker],
  providers: [DatePipe],
  templateUrl: './stockadjustment.html',
  styleUrl: './stockadjustment.css',
})
export class Stockadjustment implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly fb = inject(FormBuilder);
  private readonly adjustmentService = inject(Stockadjustmentservice);
  private readonly productService = inject(Productservice);
  private readonly stockService = inject(Stockservice);
  private readonly userStateService = inject(UserStateService);
  private readonly datePipe = inject(DatePipe);
  private readonly route = inject(ActivatedRoute);
  private cdr = inject(ChangeDetectorRef);
  private readonly transloco = inject(TranslocoService);
  private readonly lotService = inject(LotService);

  products: ProductDto[] = [];
  filteredProducts: ProductDto[] = [];
  // Dynamic tracking control instance isolated for search UI interactions
  productSearchCtrl = new FormControl('');

  // Units available for each detail row, loaded per product from the API.
  private readonly rowUnits = new WeakMap<AbstractControl, ProductUnitDto[]>();

  adjustmentForm!: FormGroup;

  // search
  showSearchModal = signal(false);
  adjustmentSearchForm!: FormGroup;
  searchResults: any[] = [];

  // dropdowns
  adjustmentStatus = signal<AdjustmentStatusDto[]>([]);
  adjustmentReasons = signal<AdjustmentReasonDto[]>([]);
  locations = signal<LocationDropdownDto[]>([]);

  ngOnInit(): void {
    this.lotService.trackedProducts().subscribe({
      next: (list) => this.serialIds.set(new Set((list ?? []).filter(x => x.trackSerials).map(x => x.productId))),
      error: (err) => console.error('Failed to load the tracked products', err)
    });
    this.loadProducts();
    this.getLocations();
    this.getAdjustmentStatus();
    this.getAdjustmentReasons();
    this.initForm();
    this.adjustmentForm.get('adjustmentStatusId')?.disable();
    // Opened from another page (the stocktaking's documents to post): ?id=12
    const openId = Number(this.route.snapshot.queryParamMap.get('id')) || 0;
    if (openId) this.loadSelectedAdjustment({ adjustmentId: openId });
    this.adjustmentSearchForm = this.fb.group({
      adjustmentCode: [''],
      locationId: [null],
      adjustmentStatusId: [null],
      adjustmentReasonId: [null],
      dateFrom: [''],
      dateTo: ['']
    });
  }

  getAdjustmentStatus(): void {
    this.adjustmentService.getAdjustmentStatus().subscribe({
      next: (res) => {
        this.adjustmentStatus.set(res);
      },
      error: (err) => {
        console.log('Failed to load adjustment status', err);
      }
    });
  }

  getAdjustmentReasons(): void {
    this.adjustmentService.getAdjustmentReasons().subscribe({
      next: (res) => {
        this.adjustmentReasons.set(res);
      },
      error: (err) => {
        console.log('Failed to load adjustment reasons', err);
      }
    });
  }

  getLocations(): void {
    this.adjustmentService.getLocations().subscribe({
      next: (res) => {
        this.locations.set(res);
      },
      error: (err) => {
        console.log('Failed to load locations', err);
      }
    });
  }

  getLocationName(locationId: number | null | undefined): string {
    return this.locations().find(l => l.locationId === locationId)?.locationName ?? '';
  }

  getReasonName(reasonId: number | null | undefined): string {
    return this.adjustmentReasons().find(r => r.adjustmentReasonId === reasonId)?.adjustmentReasonName ?? '';
  }

  private initForm(): void {
    this.adjustmentForm = this.fb.group({
      adjustmentId: [0],
      adjustmentCode: [''],
      adjustmentDate: [this.todayFormatted(), Validators.required],
      adjustmentStatusId: [1, Validators.required], // 1 for Saved
      adjustmentReasonId: [null, Validators.required],
      locationId: [null, Validators.required],
      totalCost: [0],
      totalSell: [0],
      adjustmentNote: [''],
      details: this.fb.array([], Validators.minLength(1))
    });
    this.details.valueChanges.subscribe(() => {
      this.calculateTotals();
    });
    // The serials chosen were in stock at the other location
    this.adjustmentForm.get('locationId')?.valueChanges.subscribe(() =>
      this.details.controls.forEach(r => { if (this.lineSerials(r).length) r.get('serials')?.setValue([], { emitEvent: false }); }));
    // Start with one empty row
    this.addRow();
  }

  private todayFormatted(): string {
    return this.datePipe.transform(new Date(), 'dd-MM-yyyy') ?? '';
  }

  // Getter for easy access in template and code
  get details(): FormArray {
    return this.adjustmentForm.get('details') as FormArray;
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
      systemQuantity: [detail.systemQuantity ?? 0, [Validators.required, Validators.min(0)]],
      actualQuantity: [detail.actualQuantity ?? 0, [Validators.required, Validators.min(0)]],
      differenceQuantity: [detail.differenceQuantity || 0],
      itemCost: [{ value: detail.itemCost || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemSell: [{ value: detail.itemSell || 0, disabled: true }, [Validators.required, Validators.min(0)]],
      itemTotalCost: [detail.itemTotalCost || 0],
      itemTotalSell: [detail.itemTotalSell || 0],
      detailNote: [detail.detailNote ?? ''],
      // A product tracked by serial: a loss's serials (in stock here) or a gain's (new ones)
      serials: [detail.serials ?? []]
    });
  }

  // ---- Lines imported from Excel: Barcode (or product code), Actual quantity, System quantity, Note ----
  importOpen = signal(false);
  importBusy = signal(false);
  importFileName = signal<string | null>(null);
  importRows = signal<AdjustImportRow[]>([]);
  readonly importOk = () => this.importRows().filter(r => !r.problem);
  readonly importProblems = () => this.importRows().filter(r => !!r.problem);

  openImport(): void {
    if (!this.canEdit) return;
    // The system quantities left empty come from the location's stock: the location first
    if (!this.adjustmentForm.get('locationId')?.value) {
      this.notice.say(this.transloco.translate('stockAdjustment.import.chooseLocation'), 'warning');
      return;
    }
    this.importRows.set([]);
    this.importFileName.set(null);
    this.importOpen.set(true);
  }

  downloadImportTemplate(lang: 'en' | 'ar'): void {
    this.adjustmentService.importTemplate(lang).subscribe({
      next: (blob) => saveBlob(blob, lang === 'ar' ? 'stock-adjustment-import-ar.xlsx' : 'stock-adjustment-import.xlsx'),
      error: (err) => this.importError(err)
    });
  }

  readImportFile(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.importFileName.set(file.name);
    this.importBusy.set(true);
    this.adjustmentService.importRead(file).subscribe({
      next: (r) => {
        this.importBusy.set(false);
        this.importRows.set(matchAdjustmentRows(r.rows ?? [], this.products,
          (key, p) => this.transloco.translate(key === 'noActual' ? 'stockAdjustment.import.noActual' : 'receiving.import.' + key, p)));
      },
      error: (err) => { this.importBusy.set(false); this.importRows.set([]); this.importError(err); }
    });
  }

  // The matched rows onto the adjustment. An empty system quantity is what the location has (in the line's unit);
  // a product already on it (same unit) gets the counted quantity added.
  addImported(): void {
    const rows = this.importOk();
    const locationId = Number(this.adjustmentForm.get('locationId')?.value) || null;
    if (rows.length === 0 || !this.canEdit || !locationId) return;
    const productIds = [...new Set(rows.map(r => r.product!.productId))];
    const needStock = rows.some(r => r.system === null);
    this.importBusy.set(true);
    forkJoin({
      units: forkJoin(productIds.map(id => this.productService.getProductUnits(id))),
      stock: needStock ? this.stockService.getBalance(locationId) : of([])
    }).subscribe({
      next: ({ units: unitLists, stock }) => {
        this.importBusy.set(false);
        const unitsOf = new Map(productIds.map((id, i) => [id, unitLists[i] ?? []]));
        const onHand = new Map((stock ?? []).map(b => [b.itemId, Number(b.qtyOnHand) || 0]));
        for (let i = this.details.length - 1; i >= 0; i--) if (!this.details.at(i).get('itemId')?.value) this.details.removeAt(i);
        let added = 0, merged = 0;
        for (const r of rows) {
          const units = unitsOf.get(r.product!.productId) ?? [];
          const unit = units.find(u => (u.unitBarcode ?? '').trim() === (r.product!.unitBarcode ?? '').trim())
            ?? units.find(u => u.unitFactor === 1) ?? units[0];
          if (!unit) continue;
          const existing = this.details.controls.find(c => c.get('itemId')?.value === r.product!.productId && c.get('unitId')?.value === unit.unitId) as FormGroup | undefined;
          if (existing) {
            existing.patchValue({ actualQuantity: +(Number(existing.get('actualQuantity')?.value || 0) + r.actual).toFixed(4) }, { emitEvent: false });
            this.recomputeRow(existing);
            merged++;
            continue;
          }
          const factor = Number(unit.unitFactor) || 1;
          const system = r.system ?? +((onHand.get(r.product!.productId) ?? 0) / factor).toFixed(4);
          const row = this.buildRow({
            itemId: r.product!.productId, unitId: unit.unitId, factor: unit.unitFactor,
            systemQuantity: Math.max(0, system), actualQuantity: r.actual,
            itemCost: unit.unitPurchasePrice, itemSell: unit.unitSell, detailNote: r.note
          });
          this.details.push(row);
          this.rowUnits.set(row, units);
          this.recomputeRow(row);
          added++;
        }
        if (this.details.length === 0) this.addRow();
        this.calculateTotals();
        this.details.markAsDirty();
        this.adjustmentForm.markAsDirty();
        this.importOpen.set(false);
        this.notice.say(this.transloco.translate('stockAdjustment.import.done', { added, merged }), 'success');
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

  // Mirrors the backend checks in StockAdjustmentController.ValidateDetails so the
  // user gets the message before the round trip.
  private validateDetails(): string | null {
    const rows = this.details.getRawValue();

    if (rows.some((r: any) => !(Number(r.factor) > 0))) {
      return this.transloco.translate('adjustment.messages.factorPositive');
    }

    // Actual quantity is the full counted quantity of the item, so one line per item
    const itemIds = rows.map((r: any) => r.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
      return this.transloco.translate('adjustment.messages.itemOnce');
    }

    return null;
  }

  // ---- Document status: 1 Draft, 2 Approved, 3 Cancelled ----

  private get currentId(): number {
    return Number(this.adjustmentForm.get('adjustmentId')?.value) || 0;
  }

  // A new (reset) form has no status yet, which behaves like Draft.
  private get currentStatusId(): number {
    return Number(this.adjustmentForm.get('adjustmentStatusId')?.value) || DocumentStatus.Saved;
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

  async postAdjustment(): Promise<void> {
    if (!this.canPost) return;
    if (this.adjustmentForm.dirty) {
      this.notice.say(this.transloco.translate('adjustment.messages.saveBeforePost'), 'warning');
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('adjustment.messages.confirmPost')))) return;
    this.runStatusAction(this.adjustmentService.postAdjustment(this.currentId, this.currentUserId()), 'adjustment.messages.posted');
  }

  async unpostAdjustment(): Promise<void> {
    if (!this.canUnpost) return;
    if (!(await this.notice.ask(this.transloco.translate('adjustment.messages.confirmUnpost'), { danger: true }))) return;
    this.runStatusAction(this.adjustmentService.unpostAdjustment(this.currentId, this.currentUserId()), 'adjustment.messages.unposted');
  }

  async cancelAdjustment(): Promise<void> {
    if (!this.canCancel) return;
    if (!(await this.notice.ask(this.transloco.translate('adjustment.messages.confirmCancel'), { danger: true }))) return;
    this.runStatusAction(this.adjustmentService.cancelAdjustment(this.currentId, this.currentUserId()), 'adjustment.messages.cancelled');
  }

  // The PDF is printed in the language selected in the navbar.
  private readonly language = inject(LanguageService);

  get canPrint(): boolean {
    return this.currentId > 0;
  }

  // Prints the last saved version of the document, whatever its status.
  printAdjustment(): void {
    if (!this.canPrint) return;
    openPdf(this.adjustmentService.printAdjustment(this.currentId, this.language.current()), (err) => this.handleApiError(err), this.transloco);
  }

  private currentUserId(): string {
    return this.userStateService.currentUser()?.userId ?? '';
  }

  // Shows the translated success message, then reloads the document so the new status and the server-recalculated figures show.
  private runStatusAction(request: Observable<any>, successKey: string): void {
    const id = this.currentId;
    request.subscribe({
            next: () => {
        this.notice.say(this.transloco.translate(successKey), 'success');
        this.loadSelectedAdjustment({ adjustmentId: id });
      },
      error: (err) => this.handleApiError(err)
    });
  }

  // Only a Draft document can be edited; Approved and Cancelled ones are read-only.
  private applyEditState(): void {
    this.adjustmentForm.markAsPristine();
    if (this.canEdit) {
      this.adjustmentForm.enable({ emitEvent: false });
      this.adjustmentForm.get('adjustmentStatusId')?.disable({ emitEvent: false });
      // Factor, cost and sell come from the product unit and are never typed in
      this.details.controls.forEach(row => ['factor', 'itemCost', 'itemSell'].forEach(name => row.get(name)?.disable({ emitEvent: false })));
    } else {
      this.adjustmentForm.disable({ emitEvent: false });
    }
  }

  submit(): void {
    if (!this.canEdit) {
      this.notice.say(this.transloco.translate('adjustment.messages.onlySavedEditable'), 'warning');
      return;
    }

    if (this.adjustmentForm.invalid) {
      console.error('--- Form Validation Failure Details ---');
      Object.keys(this.adjustmentForm.controls).forEach(key => {
        const controlErrors = this.adjustmentForm.get(key)?.errors;
        if (controlErrors != null) {
          console.error(`Field [${key}] is invalid. Error payload:`, controlErrors);
        }
      });
      this.adjustmentForm.markAllAsTouched();
      this.notice.say(this.transloco.translate('messages.invalidFields'), 'warning');
      return; // Exit out safely
    }

    const detailsError = this.validateDetails();
    if (detailsError) {
      this.notice.say(detailsError, 'warning');
      return;
    }

    const over = this.details.controls.find(r => this.isSerialTracked(r) && this.lineSerials(r).length > this.lineUnits(r));
    if (over) {
      this.notice.say(this.transloco.translate('serials.picker.tooMany', { units: this.lineUnits(over) }) + ' (' + this.getProductDisplayName(over as FormGroup) + ')', 'warning');
      return;
    }

    const payload = { ...this.adjustmentForm.getRawValue() };
    // The serials of the products tracked by serial (saving checks them)
    payload.serials = (payload.details ?? []).filter((d: any) => this.serialIds().has(Number(d.itemId)))
      .flatMap((d: any) => ((d.serials ?? []) as string[]).map(serialNo => ({ itemId: Number(d.itemId), serialNo })));
    payload.details = (payload.details ?? []).map((d: any) => { const { serials, ...rest } = d; return rest; });
    // userId is always the current logged-in user (CreatedBy on insert, UpdatedBy on update)
    payload.userId = this.userStateService.currentUser()?.userId ?? '';
    const currentAdjustmentId = Number(payload.adjustmentId) || 0;
    payload.adjustmentId = currentAdjustmentId;
    payload.adjustmentDate = this.toApiDate(payload.adjustmentDate);

    payload.totalCost = parseFloat(payload.totalCost) || 0;
    payload.totalSell = parseFloat(payload.totalSell) || 0;

    if (currentAdjustmentId === 0) {
      this.adjustmentService.saveAdjustment(payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('adjustment.messages.saved', { code: res.adjustmentCode }), 'success');
          this.resetValidationAndRefresh(res.adjustmentId, res.adjustmentCode);
        },
        error: (err) => {
          console.error('Full Error Object Details:', err);
          this.handleApiError(err);
        }
      });
    } else {
      this.adjustmentService.updateAdjustment(currentAdjustmentId, payload).subscribe({
        next: (res) => {
          this.notice.say(this.transloco.translate('adjustment.messages.updated'), 'success');
          this.adjustmentForm.markAsPristine();
          this.adjustmentForm.markAsUntouched();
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

  createNewAdjustment(): void {
    this.adjustmentForm.reset({
      adjustmentId: 0,
      adjustmentCode: '',
      adjustmentDate: this.todayFormatted(),
      adjustmentStatusId: 1,
      adjustmentReasonId: null,
      locationId: null,
      totalCost: 0,
      totalSell: 0,
      adjustmentNote: ''
    });

    this.details.clear();
    this.addRow();

    this.productSearchCtrl.setValue('', { emitEvent: false });
    this.filteredProducts = [...this.products];
    this.applyEditState();
  }

  // ---- Serials: a product tracked by serial names its units (the button beside Remove) ----
  readonly serialIds = signal(new Set<number>());
  readonly serialPicker = signal<{ row: number; productId: number; locationId: number; name: string; units: number; mode: 'out' | 'in'; selected: string[]; taken: string[] } | null>(null);

  isSerialTracked(row: AbstractControl): boolean {
    return this.serialIds().has(Number(row.get('itemId')?.value));
  }

  // The base units the line adds or takes out (the difference): as many serials
  lineUnits(row: AbstractControl): number {
    return Math.ceil(Math.abs((Number(row.get('actualQuantity')?.value) || 0) - (Number(row.get('systemQuantity')?.value) || 0)) * (Number(row.get('factor')?.value) || 1) - 0.0005);
  }

  // out: serials in stock here leave; in: new serials come in
  lineMode(row: AbstractControl): 'out' | 'in' {
    return (Number(row.get('actualQuantity')?.value) || 0) > (Number(row.get('systemQuantity')?.value) || 0) ? 'in' : 'out';
  }

  lineSerials(row: AbstractControl): string[] {
    return (row.get('serials')?.value as string[]) ?? [];
  }

  serialsDone(row: AbstractControl): boolean {
    return this.lineSerials(row).length === this.lineUnits(row);
  }

  openSerials(i: number): void {
    const row = this.details.at(i);
    const locationId = Number(this.adjustmentForm.get('locationId')?.value) || 0;
    if (!locationId) {
      this.notice.say(this.transloco.translate('serials.picker.chooseLocation'), 'warning');
      return;
    }
    const itemId = Number(row.get('itemId')?.value);
    this.serialPicker.set({
      row: i, productId: itemId, locationId, name: this.getProductDisplayName(row as FormGroup), units: this.lineUnits(row),
      mode: this.lineMode(row), selected: this.lineSerials(row),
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

  // The serials of a loaded document (per product) shared out over its lines of that product
  private spreadSerials(serials: { itemId: number; serialNo: string }[]): void {
    const pool = new Map<number, string[]>();
    for (const s of serials) pool.set(s.itemId, [...(pool.get(s.itemId) ?? []), s.serialNo]);
    for (const row of this.details.controls) {
      const left = pool.get(Number(row.get('itemId')?.value));
      if (left?.length) row.get('serials')?.setValue(left.splice(0, this.lineUnits(row)), { emitEvent: false });
    }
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
      this.adjustmentForm.get('adjustmentDate')?.setValue(formattedDate);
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
    this.adjustmentSearchForm.reset();
    this.searchResults = [];
  }

  executeSearch(): void {
    const criteria = this.adjustmentSearchForm.value;

    this.adjustmentService.adjustmentSearch(criteria).subscribe({
      next: (results) => {
        this.searchResults = results;
        this.adjustmentSearchForm.markAsTouched();
        this.cdr.detectChanges();
      },
      error: (err) => {
        console.error('Failed to retrieve matching adjustment entries:', err);
      }
    });
  }

  loadSelectedAdjustment(adjustmentRecord: any): void {
    this.adjustmentService.getAdjustmentById(adjustmentRecord.adjustmentId).subscribe({
      next: (fullAdjustment: any) => {
        this.adjustmentForm.patchValue({
          adjustmentId: fullAdjustment.adjustmentId,
          adjustmentCode: fullAdjustment.adjustmentCode,
          // Keep the dd-MM-yyyy display format that submit() expects
          adjustmentDate: fullAdjustment.adjustmentDate
            ? this.datePipe.transform(fullAdjustment.adjustmentDate, 'dd-MM-yyyy')
            : this.todayFormatted(),
          adjustmentStatusId: fullAdjustment.adjustmentStatusId,
          adjustmentReasonId: fullAdjustment.adjustmentReasonId,
          locationId: fullAdjustment.locationId,
          adjustmentNote: fullAdjustment.adjustmentNote
        });

        const detailsArray = this.details;
        detailsArray.clear();

        if (fullAdjustment.details && fullAdjustment.details.length > 0) {
          fullAdjustment.details.forEach((detail: any) => detailsArray.push(this.buildRow(detail)));
          this.spreadSerials(fullAdjustment.serials ?? []);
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
        console.error('Failed to load full adjustment document data:', err);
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

  get totalDifference(): number {
    const details = this.details.value || [];
    return details.reduce((sum: number, row: any) => sum + (parseFloat(row.differenceQuantity) || 0), 0);
  }

  // Recomputes one row's derived amounts from its inputs, matching the backend's
  // StockAdjustmentController.MapToEntity: Difference = Actual - System, and the line
  // totals are that (signed) difference x cost/sell.
  private recomputeRow(rowForm: FormGroup): void {
    const systemQuantity = Number(rowForm.get('systemQuantity')?.value) || 0;
    const actualQuantity = Number(rowForm.get('actualQuantity')?.value) || 0;
    const itemCost = Number(rowForm.get('itemCost')?.value) || 0;
    const itemSell = Number(rowForm.get('itemSell')?.value) || 0;

    const differenceQuantity = actualQuantity - systemQuantity;
    const itemTotalCost = differenceQuantity * itemCost;
    const itemTotalSell = differenceQuantity * itemSell;

    rowForm.patchValue({
      differenceQuantity: +differenceQuantity.toFixed(4),
      itemTotalCost: +itemTotalCost.toFixed(4),
      itemTotalSell: +itemTotalSell.toFixed(4)
    }, { emitEvent: false });
  }

  // Recomputes every row, then rolls the totals up to the header fields.
  private calculateTotals(): void {
    this.details.controls.forEach(ctrl => this.recomputeRow(ctrl as FormGroup));

    const rows = this.details.value || [];
    const totalCost = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalCost) || 0), 0);
    const totalSell = rows.reduce((sum: number, r: any) => sum + (Number(r.itemTotalSell) || 0), 0);

    this.adjustmentForm.patchValue({
      totalCost: +totalCost.toFixed(4),
      totalSell: +totalSell.toFixed(4)
    }, { emitEvent: false });

    this.cdr.detectChanges();
  }

  private resetValidationAndRefresh(id: number, code: string): void {
    this.adjustmentForm.markAsPristine();
    this.adjustmentForm.markAsUntouched();
    this.adjustmentForm.patchValue({
      adjustmentId: id,
      adjustmentCode: code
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

  // The document's location dropdown: last-level locations (plus the document's own)
  locationOptions() {
    return entryLocations(this.locations(), this.adjustmentForm?.get('locationId')?.value);
  }
}
