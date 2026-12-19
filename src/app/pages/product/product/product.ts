import { LotService } from '../../../core/services/Inventory/lotservice';
import { Productlist } from './../productlist/productlist';
import { ChangeDetectorRef, Component, computed, inject, Input, NgZone, OnChanges, OnInit, signal } from '@angular/core';
import { SearchOption, SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe, SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { AbstractControl, FormArray, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { DomSanitizer, SafeUrl } from '@angular/platform-browser';
import { CommonModule } from '@angular/common';
import { Productservice, UploadResult } from '../../../core/services/product/productservice';
import { splitBarcodes } from '../../../shared/utils/extra-barcodes';
import { Categoryservice } from '../../../core/services/category/categoryservice';;
import { Brandservice } from '../../../core/services/brand/brandservice';
import { CategoryProductOption } from '../../../shared/interfaces/category-product-option';
import { Brand } from '../../../shared/interfaces/brand';
import { ProductUnit } from '../../../shared/interfaces/product-unit';
import { UnitDto } from '../../../shared/dto/unit-dto';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { environment } from '../../../core/environments/environment';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { ScaleDepartment, Settingsservice, TaxClass } from '../../../core/services/settings/settingsservice';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';

export interface ProductImage {
  imageId: number;
  productId: number;
  imageUrl: string;
}

import { ProductLocation } from '../../../shared/interfaces/product-location';

import { ProductLookupService } from '../../../core/services/product/productlookupservice';
import { Country, MeasurementUnit, ProductNature, ProductType } from '../../../shared/interfaces/product-lookups';
import { RecordId } from '../../../shared/components/record-id/record-id';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { Decimals } from '../../../shared/directives/decimals';

import { NoticeService } from '../../../core/services/notice/notice-service';
import { safeImageUrl } from '../../../shared/utils/safe-url';
import { showFormProblems } from '@shared/utils/form-problems';
@Component({
  selector: 'app-product',
  imports: [Decimals, PricePipe, RecordId, CommonModule, ReactiveFormsModule, RouterLink, FormsModule, TranslocoDirective, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe],
  templateUrl: './product.html',
  styleUrl: './product.css',
})
export class Product implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)

  private formBuilder = inject(FormBuilder);
  private productservice = inject(Productservice);
  private categoryservice = inject(Categoryservice);
  private brandservice = inject(Brandservice);
  private domSanitizer = inject(DomSanitizer);
  private zone = inject(NgZone);
  private changeDetectorRef = inject(ChangeDetectorRef);
  private readonly activatedRoute = inject(ActivatedRoute);
  private readonly route = inject(Router);
  private readonly userStateService = inject(UserStateService);
  private readonly settingsService = inject(Settingsservice);   // scale departments
  private readonly transloco = inject(TranslocoService);

  selectedFile?: File | null | undefined = null;
  imagebase64string: any;
  existingImage?: string;
  isEditMode = signal(false);
  // Only true once the user has actually attempted to submit - gates the unit-row
  // error banner/highlighting so it doesn't fire on the first blur while still typing.
  submitted = signal(false);
  // All categories with their level; products can only go on the last level (acceptsProducts)
  categoryOptions = signal<CategoryProductOption[]>([]);
  brands: Brand[] = [];
  unitTypes = signal<UnitDto[]>([]);
  currentProductId: number = 0;
  actualBase64ForBackend: string = '';
  /////////// multiple files upload ///////////
  selectedFiles: File[] = [];
  previews: string[] = [];
  uploadResults: UploadResult[] = [];
  uploadProgress: number = 0;
  isUploading: boolean = false;
  existingImages: ProductImage[] = [];
  isLoadingImages = signal(false);
  //////////

  // The unit the first row must be: Kilogram for a scale item sold by weight, else Piece. Both are system units
  // with fixed ids (Products > Unit types), found by id: their names come in the user's language.
  // (productForm is not there yet while it is being built)
  private static readonly PieceUnitId = 1;
  private static readonly KilogramUnitId = 3;
  private baseUnit() {
    const id = this.soldByWeight() ? Product.KilogramUnitId : Product.PieceUnitId;
    return this.unitTypes().find((u) => u.unitId === id);
  }

  // Cross-row rule: the FIRST unit row must be the base unit (Piece, or Kilogram when sold by weight)
  // with factor 1, and no other
  // row may also use factor 1 (factor 1 is reserved for the base/piece unit).
  // Declared as an arrow function class field (not a method) so `this` is bound
  // correctly when Angular's forms module invokes it, and placed before `productForm`
  // since field initializers run in declaration order and productForm references it.
  private unitsArrayValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    const array = control as FormArray;
    if (!array || array.length === 0) return null;

    const pieceUnit = this.baseUnit();

    const rows = array.controls.map((c) => c.value as { unitId: number | null; unitFactor: number });
    const errors: ValidationErrors = {};

    if (pieceUnit) {
      const first = rows[0];
      if (first?.unitId !== pieceUnit.unitId || Number(first?.unitFactor) !== 1) {
        errors['firstUnitMustBePiece'] = true;
      }
    }

    const extraFactorOnes = rows.some((r, i) => i > 0 && Number(r.unitFactor) === 1);
    if (extraFactorOnes) {
      errors['duplicateBaseFactor'] = true;
    }

    return Object.keys(errors).length > 0 ? errors : null;
  };

  productForm = this.formBuilder.group({
    productId: [null as number | null],                      // optional for edit
    productCode: [''],                                       // unique; empty = the next number when saved
    productNameAr: ['', Validators.required],
    productNameEn: ['', Validators.required],
    productDescriptionAr: [''],
    productDescriptionEn: [''],
    categoryId: [null as number | null, Validators.required],
    brandId: [null as number | null],
    originCountryId: [null as number | null],   // country of origin (optional)
    productTypeId: [1 as number | null, Validators.required],   // how it is received (required; new: Direct receiving)
    productNatureId: [null as number | null],   // Finished product, Raw material ... (optional)
    // What one piece holds: a measurement unit and its size, e.g. 0.250 Liter, 100 ml (optional; both or none)
    measurementUnitId: [null as number | null],
    measurementSize: [null as number | null],
    taxClassId: [null as number | null],        // null = the default class (Settings > Taxes)
    imageCover: [null as string | null],                     // file object or image URL
    ratingsAverage: [0, [Validators.min(0), Validators.max(5)]],
    ratingsQuantity: [0, [Validators.min(0)]],
    sold: [0, [Validators.min(0)]],
    isActive: [true],
    // A scale item: by weight (kg, base unit Kilogram) or by quantity (pieces). Its PLU is the base unit's
    // barcode. Department and expiry days are required for a scale item only (expiry 0 = no expiry).
    isWeighed: [false],
    scaleSaleType: ['WEIGHT' as 'WEIGHT' | 'COUNT'],
    scaleDepartmentId: [null as number | null],
    expiryDays: [null as number | null],
    userId: ['', [Validators.required]],
    // No longer required: ImageCover is nullable on the backend, and requiring a
    // re-upload on every edit blocked updates whenever the user didn't pick a new file.
    productImage: [File],
    units: this.formBuilder.array([], this.unitsArrayValidator)
  });


  ngOnInit(): void {
    this.loadDropdowns();

    // userId has no input field in this form - it's always the current logged-in user,
    // whether inserting (CreatedBy) or updating (UpdatedBy on the backend). Set it here
    // rather than leaving the required control empty or, on edit, overwriting it with
    // the record's original creator (see productGetById, which no longer touches it).
    this.productForm.patchValue({
      userId: this.userStateService.currentUser()?.userId ?? ''
    });

    // Scale item / sale type change which unit comes first and which fields are required
    this.productForm.get('isWeighed')?.valueChanges.subscribe(() => this.updateScaleRules());
    this.productForm.get('scaleSaleType')?.valueChanges.subscribe(() => this.updateScaleRules());
    this.settingsService.getScaleDepartments().subscribe({
      next: (list) => this.scaleDepartments.set(list),
      error: (err) => console.error('Failed to load the scale departments', err)
    });

    const id = Number(this.activatedRoute.snapshot.paramMap.get('id'));
    if (id && id > 0) {
      this.isEditMode.set(true);
      this.currentProductId = id;
      this.productGetById(id);
    }
    this.loadLocations(id > 0 ? id : 0);
    this.lookupService.countries().subscribe({
      next: (list) => this.countries.set(list ?? []),
      error: (err) => console.error('Failed to load the countries', err)
    });
    this.lookupService.productTypes().subscribe({
      next: (list) => this.productTypes.set(list ?? []),
      error: (err) => console.error('Failed to load the product types', err)
    });
    this.lookupService.productNatures().subscribe({
      next: (list) => this.productNatures.set(list ?? []),
      error: (err) => console.error('Failed to load the product natures', err)
    });
    this.lookupService.measurementUnits().subscribe({
      next: (list) => this.measurementUnits.set(list ?? []),
      error: (err) => console.error('Failed to load the measurement units', err)
    });
    this.settingsService.getTaxClasses().subscribe({
      next: (list) => this.taxClasses.set(list ?? []),
      error: (err) => console.error('Failed to load the tax classes', err)
    });
  }

  // Tax rates (Settings > Taxes); an inactive class stays listed while the product has it
  readonly taxClasses = signal<TaxClass[]>([]);

  // Country of origin (Administration > Countries), product type (fixed list) and nature (Products > Product Natures)
  readonly countries = signal<Country[]>([]);
  readonly productTypes = signal<ProductType[]>([]);
  readonly productNatures = signal<ProductNature[]>([]);
  readonly measurementUnits = signal<MeasurementUnit[]>([]);
  private readonly lookupService = inject(ProductLookupService);

  // ---- The product at each stock location: sold there or not, min / max / reserved, stock, average cost ----
  readonly locations = signal<ProductLocation[]>([]);

  loadLocations(productId: number): void {
    this.productservice.getLocations(productId).subscribe({
      next: (rows) => this.locations.set(rows ?? []),
      error: (err) => console.error('Failed to load the product locations', err)
    });
  }

  setLocation(locationId: number, field: 'isActive' | 'minQty' | 'maxQty', value: string | boolean): void {
    this.locations.update(rows => rows.map(r => {
      if (r.locationId !== locationId) return r;
      if (field === 'isActive') return { ...r, isActive: !!value };
      const text = String(value).trim();
      const number = text === '' ? null : Math.max(0, Number(text) || 0);
      return { ...r, [field]: number };
    }));
  }

  // Where the reserved quantity comes from (tooltip)
  reservedDetail(row: ProductLocation): string {
    const n = (v: number) => (Math.round(v * 1000) / 1000).toString();
    return [
      `${this.transloco.translate('product.locations.fromReturns')}: ${n(row.reservedReturns)}`,
      `${this.transloco.translate('product.locations.fromTransfers')}: ${n(row.reservedTransfers)}`,
      `${this.transloco.translate('product.locations.fromHeld')}: ${n(row.reservedHeld)}`,
      `${this.transloco.translate('product.locations.fromProduction')}: ${n(row.reservedProduction)}`,
    ].join(String.fromCharCode(10));
  }

  // A location whose maximum is below its minimum (shown in red; the save is refused)
  isLocationInvalid(row: ProductLocation): boolean {
    return row.minQty !== null && row.maxQty !== null && row.maxQty < row.minQty;
  }

  // Saved with the product. After an update: back to the list; after an insert the screen stays
  // (in edit mode, so the gallery images can be added)
  // ---- Lot and expiry tracking (api/lots): saved after the product, with its own call ----
  private readonly lotService = inject(LotService);
  // A product is tracked by lot (lot no. + expiry) or by serial number, not both
  readonly trackLots = signal(false);
  readonly trackSerials = signal(false);
  private savedTracking = { lots: false, serials: false };

  readonly trackingOptions = [
    { key: 'none', icon: 'fa-ban' },
    { key: 'lots', icon: 'fa-calendar-xmark' },
    { key: 'serials', icon: 'fa-hashtag' },
  ] as const;

  tracking(): 'none' | 'lots' | 'serials' {
    return this.trackLots() ? 'lots' : this.trackSerials() ? 'serials' : 'none';
  }

  setTracking(kind: 'none' | 'lots' | 'serials'): void {
    this.trackLots.set(kind === 'lots');
    this.trackSerials.set(kind === 'serials');
    this.productForm.markAsDirty();
  }

  private loadTracking(productId: number): void {
    this.lotService.trackedProducts().subscribe({
      next: (list) => {
        const t = (list ?? []).find(x => x.productId === productId);
        this.trackLots.set(!!t?.trackLots);
        this.trackSerials.set(!!t?.trackSerials);
        this.savedTracking = { lots: !!t?.trackLots, serials: !!t?.trackSerials };
      },
      error: () => { }
    });
  }

  // Turns tracking on / off when it was changed, then goes on
  private saveTracking(productId: number, then: () => void): void {
    if (!productId || (this.trackLots() === this.savedTracking.lots && this.trackSerials() === this.savedTracking.serials)) { then(); return; }
    this.lotService.setTracking(productId, this.trackLots(), this.trackSerials()).subscribe({
      next: () => { this.savedTracking = { lots: this.trackLots(), serials: this.trackSerials() }; then(); },
      error: (err) => {
        if (err.status !== 403) this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
        then();
      }
    });
  }

  private saveLocations(productId: number, leave: boolean): void {
    const done = () => {
      if (leave) this.route.navigate(['/products']);
      else this.loadLocations(productId);
    };
    const rows = this.locations().map(r => ({
      locationId: r.locationId, isActive: r.isActive, minQty: r.minQty, maxQty: r.maxQty
    }));
    if (!productId || rows.length === 0) {
      done();
      return;
    }
    this.productservice.saveLocations(productId, rows).subscribe({
      next: () => done(),
      error: (err) => {
        if (err.status !== 403) this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
        this.loadLocations(productId);
      }
    });
  }

  // Getter for easy access to the units rows in template and code
  get units(): FormArray {
    return this.productForm.get('units') as FormArray;
  }

  // ---- Scale items ----
  readonly scaleDepartments = signal<ScaleDepartment[]>([]);

  isScaleItem(): boolean {
    return !!this.productForm?.get('isWeighed')?.value;
  }

  // Sold in kilograms (a scale item sold by weight)
  soldByWeight(): boolean {
    return this.isScaleItem() && this.productForm?.get('scaleSaleType')?.value !== 'COUNT';
  }

  // The PLU the scale prints: the barcode of the base unit (the first row)
  plu(): string {
    return String((this.units.at(0)?.get('unitBarcode')?.value) ?? '').trim();
  }

  departmentName(d: ScaleDepartment): string {
    return (this.transloco.getActiveLang() === 'ar' ? (d.nameAr || d.nameEn) : (d.nameEn || d.nameAr)) ?? '';
  }

  // Department and expiry days (0 = no expiry) are required for a scale item only; the base unit depends on the type
  private updateScaleRules(): void {
    const scale = this.isScaleItem();
    const dept = this.productForm.get('scaleDepartmentId');
    const days = this.productForm.get('expiryDays');
    dept?.setValidators(scale ? [Validators.required] : null);
    days?.setValidators(scale ? [Validators.required, Validators.min(0), Validators.max(9999)] : null);
    dept?.updateValueAndValidity({ emitEvent: false });
    days?.updateValueAndValidity({ emitEvent: false });
    this.syncBaseRow();
    this.units.updateValueAndValidity();
  }

  // The first unit row is the base unit and cannot be changed by hand: Piece, or Kilogram when the
  // product is a scale item sold by weight. It follows the scale settings (its barcode, cost and
  // sell stay). A first row that is not a factor-1 unit gets the base row inserted before it.
  private syncBaseRow(): void {
    const base = this.baseUnit();
    if (!base || !this.productForm) return;
    const first = this.units.at(0);
    if (!first || Number(first.get('unitFactor')?.value) !== 1) {
      this.units.insert(0, this.newUnitRow(base.unitId, 1));
    } else if (first.get('unitId')?.value !== base.unitId) {
      first.patchValue({ unitId: base.unitId });
    }
  }

  // Shown in the locked first row
  baseUnitName(): string {
    return this.baseUnit()?.unitTypeName ?? '';
  }

  // Other rows cannot use the base unit (it is the first row)
  isBaseUnit(unitId: number): boolean {
    return unitId === this.baseUnit()?.unitId;
  }

  // A unit without a manufacturer (international) barcode gets an in-store one (EAN-13 starting 20);
  // the base unit of a scale item gets the next PLU of its scale department
  async generateBarcode(index: number): Promise<void> {
    const row = this.units.at(index);
    if (!row) return;
    const current = String(row.get('unitBarcode')?.value ?? '').trim();

    const onForm = (this.units.value as ProductUnit[])
      .map(u => String(u.unitBarcode ?? '').trim())
      .filter(b => !!b);

    if (this.isScaleItem() && index === 0) {
      const department = this.productForm.get('scaleDepartmentId')?.value;
      if (!department) {
        this.notice.say(this.transloco.translate('product.messages.chooseScaleDepartment'), 'warning');
        return;
      }
      if (current && !(await this.notice.ask(this.transloco.translate('product.messages.confirmReplaceBarcode', { barcode: current })))) return;
      this.productservice.generatePlu(department, onForm).subscribe({
        next: (res) => {
          if (!res.barcode) return;
          row.patchValue({ unitBarcode: res.barcode });
          row.get('unitBarcode')?.markAsDirty();
        },
        error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
      });
      return;
    }

    if (current && !(await this.notice.ask(this.transloco.translate('product.messages.confirmReplaceBarcode', { barcode: current })))) return;
    this.productservice.generateUnitBarcodes(1, onForm).subscribe({
      next: (res) => {
        const code = res.barcodes?.[0];
        if (!code) return;
        row.patchValue({ unitBarcode: code });
        row.get('unitBarcode')?.markAsDirty();
      },
      error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  private newUnitRow(unitId: number | null, unitFactor: number | null) {
    return this.formBuilder.group({
      unitId: [unitId, Validators.required],
      unitFactor: [unitFactor, [Validators.required, Validators.min(1)]],
      unitBarcode: ['', Validators.required],
      extraBarcodes: [[] as string[]],      // more barcodes of the unit (the one above stays its default)
      unitPurchasePrice: [0, [Validators.required, Validators.min(0)]],
      unitSell: [0, [Validators.required, Validators.min(0)]],
      isActive: [true]
    });
  }

  // ---- Extra barcodes of a unit: scanned or typed anywhere, they find the same unit ----
  extraBarcodesOf(i: number): string[] {
    return (this.units.at(i)?.get('extraBarcodes')?.value as string[]) ?? [];
  }

  // Every barcode on the form (default and extra), to keep each one once
  private formBarcodes(): string[] {
    return this.units.controls.flatMap(r => [String(r.get('unitBarcode')?.value ?? '').trim(), ...((r.get('extraBarcodes')?.value as string[]) ?? [])])
      .filter(b => b.length > 0);
  }

  // The unit's barcodes dialog: a draft of its extra barcodes, applied to the row with Done (Cancel leaves it)
  barcodeDialog = signal<{ row: number; unitName: string; defaultBarcode: string; codes: string[]; canSave: boolean } | null>(null);
  barcodeError = signal('');
  barcodeChecking = signal(false);
  barcodeSaving = signal(false);
  // The units of the product as saved (loaded or saved): their extra barcodes can be saved
  private savedUnitIds = new Set<number>();

  openBarcodes(i: number): void {
    const row = this.units.at(i);
    const unitId = Number(row?.get('unitId')?.value) || 0;
    const unitName = this.unitTypes().find(u => u.unitId === unitId)?.unitTypeName ?? '';
    // A saved product and a unit it already has (a new or changed unit row is saved with the product first)
    const canSave = this.isEditMode() && this.currentProductId > 0 && this.savedUnitIds.has(unitId) && !row?.get('unitId')?.dirty;
    this.barcodeError.set(canSave ? '' : this.transloco.translate('product.extraBarcodes.saveProductFirst'));
    this.barcodeDialog.set({ row: i, unitName, defaultBarcode: String(row?.get('unitBarcode')?.value ?? '').trim(), codes: [...this.extraBarcodesOf(i)], canSave });
  }

  closeBarcodes(): void {
    this.barcodeDialog.set(null);
  }

  // Save: the unit's extra barcodes are saved now (the product's Save does not send them)
  saveBarcodes(): void {
    const d = this.barcodeDialog();
    if (!d || !d.canSave || this.barcodeSaving()) return;
    const row = this.units.at(d.row);
    const unitId = Number(row?.get('unitId')?.value) || 0;
    this.barcodeSaving.set(true);
    this.productservice.saveUnitBarcodes(this.currentProductId, unitId, d.codes).subscribe({
      next: (res) => {
        this.barcodeSaving.set(false);
        row?.get('extraBarcodes')?.setValue(splitBarcodes(res?.extraBarcodes), { emitEvent: false });
        this.barcodeDialog.set(null);
        this.notice.say(this.transloco.translate('product.extraBarcodes.saved'), 'success');
      },
      error: (err) => {
        this.barcodeSaving.set(false);
        this.barcodeError.set(err?.error?.message || this.transloco.translate('messages.unexpectedError'));
      }
    });
  }

  // Scanned or typed: once on the product, and not used by another product
  addDraftBarcode(input: HTMLInputElement): void {
    const d = this.barcodeDialog();
    const code = input.value.trim();
    this.barcodeError.set('');
    if (!d || !code) return;
    if (code.includes(',') || code.includes('>')) {
      this.barcodeError.set(this.transloco.translate('product.extraBarcodes.badCharacters'));
      return;
    }
    // The other rows' barcodes and this dialog's (the row's own extras are the draft)
    const onForm = [
      ...this.units.controls.flatMap((r, idx) => [String(r.get('unitBarcode')?.value ?? '').trim(),
        ...(idx === d.row ? [] : ((r.get('extraBarcodes')?.value as string[]) ?? []))]),
      ...d.codes,
    ];
    if (onForm.some(b => b.toLowerCase() === code.toLowerCase())) {
      this.barcodeError.set(this.transloco.translate('product.extraBarcodes.onForm', { barcode: code }));
      input.select();
      return;
    }
    const excludeProductId = this.isEditMode() && this.currentProductId > 0 ? this.currentProductId : undefined;
    this.barcodeChecking.set(true);
    this.productservice.checkUnitBarcodes([code], excludeProductId).subscribe({
      next: (res) => {
        this.barcodeChecking.set(false);
        if (res.existingBarcodes?.length) {
          this.barcodeError.set(this.transloco.translate('product.messages.barcodesInUse', { barcodes: code }));
          input.select();
          return;
        }
        this.barcodeDialog.update(x => x ? { ...x, codes: [...x.codes, code] } : x);
        input.value = '';
        input.focus();
      },
      error: () => {
        this.barcodeChecking.set(false);
        this.barcodeError.set(this.transloco.translate('product.messages.barcodeCheckFailed'));
      }
    });
  }

  removeDraftBarcode(code: string): void {
    this.barcodeDialog.update(x => x ? { ...x, codes: x.codes.filter(b => b !== code) } : x);
  }

  // The extra barcodes of the product loaded (its units endpoint)
  private loadExtraBarcodes(productId: number): void {
    this.savedUnitIds.clear();
    this.productservice.getProductUnits(productId).subscribe({
      next: (units) => (units ?? []).forEach(u => {
        const row = this.units.controls.find(r => Number(r.get('unitId')?.value) === u.unitId);
        row?.get('extraBarcodes')?.setValue(splitBarcodes(u.extraBarcodes), { emitEvent: false });
        this.savedUnitIds.add(u.unitId);
      }),
      error: (err) => console.error('Failed to load the extra barcodes', err)
    });
  }

  // The first row is always the base unit; the others are bigger units (factor 2 or more)
  addUnitRow(): void {
    if (this.units.length === 0) {
      this.syncBaseRow();
      return;
    }
    this.units.push(this.newUnitRow(null, null));
  }

  // The base unit (first row) cannot be removed
  removeUnitRow(index: number): void {
    if (index === 0) return;
    this.units.removeAt(index);
  }

  // True when any individual unit row has an ordinary field-level problem (missing
  // unit/barcode/cost/sell) - kept separate from the array-level Piece/factor rules
  // below so each gets its own, non-overlapping error message.
  get hasIncompleteUnitRows(): boolean {
    return this.units.controls.some((c) => c.invalid);
  }

  // Drives the red border on the Factor cell for the Piece/duplicate-factor rules
  // specifically (as opposed to the ordinary required/min errors on that same field).
  isFactorInvalid(index: number): boolean {
    if (!this.submitted()) return false;

    const rows = this.units.value as { unitId: number | null; unitFactor: number }[];
    const pieceUnit = this.baseUnit();

    if (index === 0) {
      return !!pieceUnit && (rows[0]?.unitId !== pieceUnit.unitId || Number(rows[0]?.unitFactor) !== 1);
    }

    return Number(rows[index]?.unitFactor) === 1;
  }

  onResetForm(): void {
    this.trackLots.set(false);
    this.trackSerials.set(false);
    this.savedTracking = { lots: false, serials: false };
    this.productForm.reset({
      productId: null,
      productCode: '',
      productNameAr: '',
      productNameEn: '',
      productDescriptionAr: '',
      productDescriptionEn: '',
      categoryId: null,
      brandId: null,
      originCountryId: null,
      productTypeId: 1,
      productNatureId: null,
      measurementUnitId: null,
      measurementSize: null,
      taxClassId: null,
      imageCover: null,
      ratingsAverage: 0,
      ratingsQuantity: 0,
      sold: 0,
      isActive: true,
      isWeighed: false,
      scaleSaleType: 'WEIGHT',
      scaleDepartmentId: null,
      expiryDays: null,
      userId: '',
      productImage: null
    });

    this.units.clear();
    this.syncBaseRow();
    this.submitted.set(false);

    this.imagebase64string = '';
    this.selectedFile = null;
    this.existingImage = '';
    this.isEditMode.set(false);
    this.currentProductId = 0;
    this.existingImages = [];
    this.route.navigate(['/product']);
  }

  // The database refuses it while any transaction has the product, and says where it is used
  async deleteProduct(): Promise<void> {
    if (!this.isEditMode() || this.currentProductId <= 0) return;
    const v = this.productForm.getRawValue();
    const name = (this.transloco.getActiveLang() === 'ar' ? (v.productNameAr || v.productNameEn) : (v.productNameEn || v.productNameAr)) ?? '';
    if (!(await this.notice.ask(this.transloco.translate('product.confirmDelete', { name }), { danger: true }))) return;
    this.productservice.productDelete(this.currentProductId).subscribe({
      next: () => {
        this.notice.say(this.transloco.translate('product.deleted'), 'success');
        this.route.navigate(['/products']);
      },
      error: (err) => {
        if (err?.status === 403 && !err?.error?.message) return;
        this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }


  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;

    if (input.files && input.files.length > 0) {
      // 1. If there's an old preview, revoke it to free up memory
      if (this.imagebase64string && typeof this.imagebase64string === 'string') {
        URL.revokeObjectURL(this.imagebase64string);
      }

      const file = input.files[0];
      this.selectedFile = file;

      // 2. Create the new URL
      const objectUrl = URL.createObjectURL(file);
      this.imagebase64string = safeImageUrl(objectUrl);

      this.changeDetectorRef.detectChanges();

      // 3. Still do your Base64 conversion if your backend needs it
      this.convertToBase64(file).then(base64 => {
        this.actualBase64ForBackend = base64;
      });
    }
  }
  convertToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e: any) => resolve(e.target.result);
      reader.onerror = (error) => reject(error);
      reader.readAsDataURL(file);
    });
  }

  getSafeUrl(base64: string) {
    if (!base64) return '';
    return safeImageUrl(base64);
  }

  // The dropdown: the categories that take products, plus the product's current one when it does not
  // (an older product saved on a higher level), so it shows - flagged - until another is chosen
  categoryChoices(): CategoryProductOption[] {
    const current = this.productForm.get('categoryId')?.value;
    return this.categoryOptions().filter(o => o.acceptsProducts || o.categoryId === current);
  }

  // The searchable category dropdown: every category with its path; the ones that cannot take products
  // are greyed out (so a product saved on a higher level still shows its category, flagged below)
  readonly categorySearchOptions = computed<SearchOption[]>(() => this.categoryOptions().map(o => ({
    id: o.categoryId,
    label: o.pathName || o.categoryName || '',
    searchText: o.categoryName ?? '',
    disabled: !o.acceptsProducts,
    hint: o.acceptsProducts ? undefined : this.transloco.translate('product.notLastLevel'),
  })));

  // The chosen category when it cannot take products (shown under the dropdown)
  categoryProblem(): CategoryProductOption | null {
    const current = this.productForm.get('categoryId')?.value;
    const option = this.categoryOptions().find(o => o.categoryId === current);
    return option && !option.acceptsProducts ? option : null;
  }

  // Validator: the category must be on the last level (the API checks it too)
  private readonly lastLevelCategory: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
    const option = this.categoryOptions().find(o => o.categoryId === control.value);
    return option && !option.acceptsProducts ? { notLastLevel: true } : null;
  };

  loadDropdowns() {
    this.categoryservice.productOptions().subscribe({
      next: (res) => {
        this.categoryOptions.set(res);
        // Re-check a category loaded before the options arrived (e.g. an older product on level 1)
        const control = this.productForm.get('categoryId');
        if (control && !control.hasValidator(this.lastLevelCategory)) control.addValidators(this.lastLevelCategory);
        control?.updateValueAndValidity();
        if (control?.invalid && control.value) control.markAsTouched();
      },
      error: (err) => console.error('Category load error:', err)
    });

    this.brandservice.getAllBrands().subscribe({
      next: (res) => (this.brands = res),
      error: (err) => console.error('Brand load error:', err)
    });

    this.productservice.unitTypeGetForDropdown().subscribe({
      next: (res) => {
        this.unitTypes.set(res);
        // The units validator depends on this list (to find "Piece") - re-run it now
        // that the list has actually arrived, in case rows were already loaded/added
        // before this response came back. Deferred via setTimeout so it runs in a
        // fresh task, outside the change-detection cycle this subscribe callback
        // fired in - calling it synchronously here can trigger NG0100
        // (ExpressionChangedAfterItHasBeenCheckedError) since Angular's forms status
        // is now signal-backed and propagates immediately.
        setTimeout(() => {
          this.syncBaseRow();
          this.units.updateValueAndValidity();
        });
      },
      error: (err) => console.error('Unit type load error:', err)
    });


  }

  onSubmit() {

    this.submitted.set(true);
    // The signed-in user (CreatedBy / UpdatedBy): the session may load after the page opened
    this.productForm.patchValue({ userId: this.userStateService.currentUser()?.userId ?? '' });

    if (!this.productForm.get('productTypeId')?.value) {
      this.notice.say(this.transloco.translate('product.messages.chooseProductType'), 'warning');
      return;
    }

    if (this.productForm.invalid) {
      this.productForm.markAllAsTouched();
      console.warn('Form is invalid - see productForm.errors / individual control errors below.');
      this.logFormErrors();
      showFormProblems(this.notice, this.transloco, this.productForm);   // names each missing / wrong field and unit line
      return;
    }

    this.verifyBarcodesThenSave();

  }

  // Checks every unit barcode on the form against the database before saving.
  // Only proceeds to insert/update if none of them already belong to another
  // product; otherwise tells the user which ones clashed and stops.
  private verifyBarcodesThenSave(): void {
    // Default and extra barcodes: each once on the form, and none used by another product
    const barcodes = this.formBarcodes();
    const twice = barcodes.find((b, i) => barcodes.findIndex(x => x.toLowerCase() === b.toLowerCase()) !== i);
    if (twice) {
      this.notice.say(this.transloco.translate('product.extraBarcodes.onForm', { barcode: twice }), 'warning');
      return;
    }

    if (barcodes.length === 0) {
      this.saveProduct();
      return;
    }

    const excludeProductId = this.isEditMode() && this.currentProductId > 0
      ? this.currentProductId
      : undefined;

    this.productservice.checkUnitBarcodes(barcodes, excludeProductId).subscribe({
      next: (res) => {
        if (res.existingBarcodes && res.existingBarcodes.length > 0) {
          this.notice.say(this.transloco.translate('product.messages.barcodesInUse', { barcodes: res.existingBarcodes.join(', ') }), 'warning');
          return;
        }
        this.saveProduct();
      },
      error: (err) => {
        console.error('Barcode check failed', err);
        this.notice.say(this.transloco.translate('product.messages.barcodeCheckFailed'), 'error');
      }
    });
  }

  private saveProduct(): void {
    const badLocation = this.locations().find(r => this.isLocationInvalid(r));
    if (badLocation) {
      this.notice.say(this.transloco.translate('product.messages.locationMinMax', { location: badLocation.locationName }), 'warning');
      return;
    }
    if (this.isEditMode()) {
      this.productUpdate();
    }
    else {
      this.productInsert();
    }
  }

  // Diagnostic helper: prints exactly which controls (including unit rows) are invalid.
  private logFormErrors(): void {
    Object.keys(this.productForm.controls).forEach((key) => {
      const control = this.productForm.get(key);
      if (control && control.invalid && key !== 'units') {
        console.warn(`Field [${key}] is invalid:`, control.errors);
      }
    });

    this.units.controls.forEach((rowControl, index) => {
      const row = rowControl as FormGroup;
      Object.keys(row.controls).forEach((fieldKey) => {
        const fieldControl = row.get(fieldKey);
        if (fieldControl && fieldControl.invalid) {
          console.warn(`Unit row [${index}] field [${fieldKey}] is invalid:`, fieldControl.errors);
        }
      });
    });
  }

  // Appends the unit rows using the indexed-key form ASP.NET Core's [FromForm] binder
  // expects for a list of complex objects: Units[0].UnitId, Units[0].UnitBarcode, etc.
  // Keys match ProductUnitDto's C# property names.
  private appendUnitsToFormData(formData: FormData, units: ProductUnit[]): void {
    units.forEach((unit, index) => {
      formData.append(`Units[${index}].UnitId`, String(unit.unitId));
      formData.append(`Units[${index}].UnitFactor`, String(unit.unitFactor));
      formData.append(`Units[${index}].UnitBarcode`, unit.unitBarcode);
      // The extra barcodes are not sent: the Unit barcodes dialog saves them on its own
      formData.append(`Units[${index}].UnitPurchasePrice`, String(unit.unitPurchasePrice));
      formData.append(`Units[${index}].UnitSell`, String(unit.unitSell));
      formData.append(`Units[${index}].IsActive`, unit.isActive ? 'true' : 'false');
    });
  }

  productInsert() {

    if (this.productForm.invalid) {
      this.productForm.markAllAsTouched();
      return;
    }

    const formData = new FormData();
    const formValues = this.productForm.value;
    // 1. Loop through keys to avoid manual repetition
    Object.keys(formValues).forEach(key => {
      // Skip the image file and units array - both are handled specifically below
      if (key === 'productImage' || key === 'units') return;
      const value = formValues[key as keyof typeof formValues];
      // Ensure we don't append 'undefined' or 'null' as strings
      if (value !== null && value !== undefined) {
        formData.append(key, value.toString());
      }
    });

    if (this.selectedFile) {
      formData.append('productImage', this.selectedFile);
    }

    this.appendUnitsToFormData(formData, this.units.value);

    // 3. Execution
    this.productservice.productInsert(formData).subscribe({
      next: (res: any) => {
        this.notice.say(this.transloco.translate('product.messages.saved'), 'success');
        this.isEditMode.set(true);
        this.currentProductId = Number(res?.productId) || this.currentProductId;
        this.saveTracking(this.currentProductId, () => this.saveLocations(this.currentProductId, false));
        // The product as saved: its new id, and the code the server gave it when left empty
        if (this.currentProductId > 0) this.productGetById(this.currentProductId);
      },
      error: (err) => {
        console.error('Insert failed', err);
        if (err.status !== 403) this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  productUpdate() {

    if (this.productForm.invalid) {
      this.productForm.markAllAsTouched();
      return;
    }

    const formData = new FormData();
    const formValues = this.productForm.getRawValue();

    // 1. Loop through keys to avoid manual repetition
    Object.keys(formValues).forEach(key => {
      // Skip the image file and units array - both are handled specifically below
      if (key === 'productImage' || key === 'units') return;
      const value = formValues[key as keyof typeof formValues];
      // Ensure we don't append 'undefined' or 'null' as strings
      if (value !== null && value !== undefined) {
        formData.append(key, value.toString());
      }
    });

    if (this.selectedFile) {
      formData.append('productImage', this.selectedFile);
    }

    this.appendUnitsToFormData(formData, this.units.value);

    // 3. Execution
    this.productservice.productUpdate(this.currentProductId, formData).subscribe({
      next: (res) => {
        console.log('Product updated successfully', res);
        this.productForm.reset();
        this.units.clear();
        this.selectedFile = null; // Clear the file after success
        this.imagebase64string = ''; // Clear the preview
        const id = this.currentProductId;
        this.saveTracking(id, () => this.saveLocations(id, true));
      },
      error: (err) => {
        console.error('Update failed', err);
        if (err.status !== 403) this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  productGetById(id: number) {
    this.loadTracking(id);
    this.productservice.productGetById(id).subscribe({
      next: (res) => {
        if (res) {
          // Fill form fields with correct names
          // NOTE: userId is intentionally NOT patched here - it stays as the current
          // logged-in user (set in ngOnInit), since it's used as UpdatedBy on save,
          // not the original creator loaded from the record.
          this.productForm.patchValue({
            productId: res.productId,
            productCode: res.productCode ?? '',
            productNameAr: res.productNameAr,
            productNameEn: res.productNameEn,
            productDescriptionAr: res.productDescriptionAr,
            productDescriptionEn: res.productDescriptionEn,
            categoryId: res.categoryId,
            brandId: res.brandId,
            originCountryId: res.originCountryId ?? null,
            productTypeId: res.productTypeId ?? null,
            productNatureId: res.productNatureId ?? null,
            measurementUnitId: res.measurementUnitId ?? null,
            measurementSize: res.measurementSize ?? null,
            taxClassId: res.taxClassId ?? null,
            imageCover: res.imageCover,
            ratingsAverage: res.ratingsAverage,
            ratingsQuantity: res.ratingsQuantity,
            sold: res.sold,
            isActive: res.isActive,
            isWeighed: !!res.isWeighed,
            scaleSaleType: res.scaleSaleType === 'COUNT' ? 'COUNT' : 'WEIGHT',
            scaleDepartmentId: res.scaleDepartmentId ?? null,
            expiryDays: res.expiryDays ?? null,
            productImage: null // file upload handled separately
          });

          // Rebuild the units rows from the loaded product
          this.units.clear();
          if (res.units && res.units.length > 0) {
            res.units.forEach((u) => {
              this.units.push(this.formBuilder.group({
                unitId: [u.unitId, Validators.required],
                unitFactor: [u.unitFactor, [Validators.required, Validators.min(1)]],
                unitBarcode: [u.unitBarcode, Validators.required],
                extraBarcodes: [[] as string[]],
                unitPurchasePrice: [u.unitPurchasePrice, [Validators.required, Validators.min(0)]],
                unitSell: [u.unitSell, [Validators.required, Validators.min(0)]],
                isActive: [u.isActive]
              }));
            });
          }
          this.syncBaseRow();
          this.loadExtraBarcodes(res.productId);

          // Load image if exists
          if (res.imageCover) {
            const baseUrl = environment.baseUrl;
            this.imagebase64string = res.imageCover.startsWith('http')
              ? res.imageCover
              : baseUrl + '/' + res.imageCover;
          }

          this.currentProductId = res.productId;
          this.isEditMode.set(true);

          // Load images AFTER product data is loaded and currentProductId is set
          if (this.currentProductId > 0) {
            this.loadExistingImages();
          }
        }
      },
      error: (err) => {
        console.error('Failed to load product:', err);
      }
    });
  }


  /////// Multiple Files Upload ///////
  loadExistingImages(): void {
    if (!this.currentProductId || this.currentProductId <= 0) {
      console.warn('Cannot load images: invalid product ID');
      return;
    }

    this.isLoadingImages.set(true);
    this.existingImages = [];

    this.productservice.getProductImages(this.currentProductId).subscribe({
      next: (res) => {
        // Use NgZone to ensure change detection runs
        this.zone.run(() => {
          this.existingImages = res || [];
          this.isLoadingImages.set(false);
          console.log('Existing images loaded:', this.existingImages);

          // Force change detection
          this.changeDetectorRef.detectChanges();
        });
      },
      error: (err) => {
        console.error('Failed to load images:', err);
        this.zone.run(() => {
          this.isLoadingImages.set(false);
          this.existingImages = [];
          this.changeDetectorRef.detectChanges();
        });
      }
    });
  }

  // ─── Handle file input selection ────────────────────────────────────────────
  onMultipleFilesSelected(event: Event): void {
    const files = (event.target as HTMLInputElement).files;

    if (!files || files.length === 0) return;

    this.selectedFiles = Array.from(files);
    this.previews = [];

    this.selectedFiles.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        this.zone.run(() => {
          this.previews.push(e.target!.result as string);
        });
      };
      reader.readAsDataURL(file);
    });
  }

  // ─── Remove a file from the selection ───────────────────────────────────────
  removeFile(index: number): void {
    this.selectedFiles.splice(index, 1);
    this.previews.splice(index, 1);
  }

  // ─── Upload selected images ─────────────────────────────────────────────────
  uploadImages(): void {

    if (this.selectedFiles.length === 0 || this.currentProductId <= 0) {
      this.notice.say(this.transloco.translate('product.messages.saveBeforeUpload'), 'warning');
      return;
    }

    this.isUploading = true;
    this.uploadResults = [];

    this.productservice.uploadImages(this.selectedFiles, this.currentProductId).subscribe({
      next: (result) => {
        this.zone.run(() => {
          if (typeof result === 'number') {
            // Progress update
            this.uploadProgress = result;
          } else {
            // Upload complete
            this.uploadResults = result;
            this.isUploading = false;
            this.uploadProgress = 0;
            this.loadExistingImages();
            this.resetSelection();
          }
        });
      },
      error: (err) => {
        console.error('Upload failed:', err);
        this.zone.run(() => {
          this.isUploading = false;
          this.uploadProgress = 0;
        });
      }
    });
  }

  // ─── Delete a single image ──────────────────────────────────────────────────
  async deleteImage(imageId: number): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('product.messages.confirmDeleteImage'), { danger: true }))) return;

    this.productservice.deleteImage(imageId).subscribe({
      next: () => {
        console.log('Image deleted successfully');
        this.loadExistingImages();
      },
      error: (err) => {
        console.error('Failed to delete image:', err);
        this.notice.say(this.transloco.translate('product.messages.deleteImageFailed'), 'error');
      }
    });
  }

  // ─── Clear file selection ───────────────────────────────────────────────────
  clearAll(): void {
    this.resetSelection();
    this.uploadResults = [];
  }

  // ─── Build full image URL ───────────────────────────────────────────────────
  getImageUrl(imageUrl: string): string {
    if (!imageUrl) {
      console.warn('Empty image URL');
      return '';
    }

    if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
      return imageUrl;
    }

    // Remove duplicate slashes and ensure single leading slash on the path
    const cleaned = imageUrl.replace(/\/\/+/g, '/').replace(/^\//, '');

    // Build final URL
    const url = `${environment.baseUrl.replace(/\/+$/, '')}/${cleaned}`;

    console.log('Image URL built:', url);
    return url;
  }

  // ─── Fallback when image fails to load ──────────────────────────────────────
  onImageError(event: Event): void {
    const img = event.target as HTMLImageElement;
    console.error('Image failed to load:', img.src);
    img.src = 'assets/placeholder.png';
  }

  // ─── Reset file selection and input ─────────────────────────────────────────
  private resetSelection(): void {
    this.selectedFiles = [];
    this.previews = [];
    const fileInput = document.getElementById('fileInput') as HTMLInputElement;
    if (fileInput) fileInput.value = '';
  }

}
