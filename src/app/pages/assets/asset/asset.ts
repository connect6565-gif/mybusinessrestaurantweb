import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { AssetService } from '../../../core/services/asset/assetservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { Supplierservice } from '../../../core/services/supplier/supplierservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import {
  Asset, AssetAccountOption, AssetCategory, AssetDisposalType, AssetEmployeeOption, AssetMethod, AssetSave, AssetTransfer
} from '../../../shared/interfaces/asset';
import { ILocation } from '../../../shared/interfaces/location';
import { Supplier } from '../../../shared/interfaces/supplier';
import { SearchSelect } from '../../../shared/components/search-select/search-select';
import { CodeSearchOptionsPipe, SearchOptionsPipe } from '../../../shared/components/search-select/search-options.pipe';
import { DateInput } from '../../../shared/components/date-input/date-input';
import { PricePipe } from '../../../shared/pipes/price.pipe';
import { leafLocations } from '../../../shared/utils/entry-locations';

// The fields of the form (the asset as typed)
interface AssetForm {
  assetCode: string;
  nameEn: string;
  nameAr: string;
  categoryId: number | null;
  serialNumber: string;
  description: string;
  supplierId: number | null;
  purchaseDate: string;
  depreciationStart: string;
  cost: number | null;
  salvageValue: number | null;
  openingDepreciation: number | null;
  method: AssetMethod;
  usefulLifeMonths: number | null;
  decliningRate: number | null;
  locationId: number | null;
  employeeId: number | null;
  creditAccountId: number | null;
  notes: string;
}

// A copy waiting for /asset/new: the asset's details without its code and serial number
let pendingCopy: { form: AssetForm; from: string; serial: string } | null = null;

interface TransferForm { transferDate: string; toLocationId: number | null; toEmployeeId: number | null; notes: string; }
interface DisposeForm { disposalDate: string; disposalType: AssetDisposalType; proceeds: number | null; accountId: number | null; notes: string; }

// Fixed assets > an asset:  /asset/new  a new one    /asset/:id  that asset
// Draft (everything can change) -> Register (posts the purchase when a paid-from account is chosen; depreciation
// starts) -> Active: monthly depreciation runs, transfers to other locations / custodians, then a sale or write-off.
// An active asset keeps its money fields; its names, serial number, description, supplier and notes still change.
@Component({
  selector: 'app-asset',
  imports: [CommonModule, TranslocoDirective, SearchSelect, SearchOptionsPipe, CodeSearchOptionsPipe, DateInput, PricePipe],
  templateUrl: './asset.html',
})
export class AssetPage implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly service = inject(AssetService);
  private readonly locationService = inject(LocationService);
  private readonly supplierService = inject(Supplierservice);
  private readonly transloco = inject(TranslocoService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  // ---- Lookups ----
  categories = signal<AssetCategory[]>([]);
  locations = signal<ILocation[]>([]);
  employees = signal<AssetEmployeeOption[]>([]);
  suppliers = signal<Supplier[]>([]);
  accounts = signal<AssetAccountOption[]>([]);
  readonly activeCategories = computed(() => this.categories().filter(c => c.isActive || c.categoryId === this.form().categoryId));
  readonly activeEmployees = computed(() => this.employees().filter(e => e.statusId === 1 || e.employeeId === this.form().employeeId));

  // ---- The asset (null = a new one) ----
  asset = signal<Asset | null>(null);
  form = signal<AssetForm>(this.blank());
  loading = signal(false);
  busy = signal(false);
  transferForm = signal<TransferForm | null>(null);
  disposeForm = signal<DisposeForm | null>(null);
  private saved = signal('');
  copiedFrom = signal<string | null>(null);   // a new asset copied from this one (code)
  private copiedSerial = '';                   // and its serial number: the copy needs another one

  readonly status = computed(() => this.asset()?.statusId ?? 1);
  readonly isDraft = computed(() => this.status() === 1);
  readonly canEditInfo = computed(() => this.status() === 1 || this.status() === 2);   // names, serial, notes ...
  readonly isDirty = computed(() => this.canEditInfo() && JSON.stringify(this.form()) !== this.saved());
  // The latest transfer can be undone
  readonly latestTransferId = computed(() => this.asset()?.transfers[0]?.transferId ?? null);

  // What it would be depreciated by (straight line), to show while typing
  readonly monthly = computed(() => {
    const f = this.form();
    const life = Number(f.usefulLifeMonths) || 0;
    if (f.method !== 'SL' || life <= 0) return null;
    return Math.round(((Number(f.cost) || 0) - (Number(f.salvageValue) || 0) - (Number(f.openingDepreciation) || 0)) / life * 1000) / 1000;
  });

  // The disposal as it would be posted
  readonly disposeGainLoss = computed(() => {
    const d = this.disposeForm();
    const a = this.asset();
    if (!d || !a) return 0;
    return Math.round(((d.disposalType === 'SALE' ? Number(d.proceeds) || 0 : 0) - a.bookValue) * 1000) / 1000;
  });

  ngOnInit(): void {
    this.service.categories().subscribe({ next: l => this.categories.set(l ?? []), error: e => this.showError(e) });
    this.locationService.getAssigned().subscribe({ next: l => this.locations.set(leafLocations(l)), error: e => this.showError(e) });
    this.service.employeeOptions().subscribe({ next: l => this.employees.set(l ?? []), error: () => {} });
    this.service.accountOptions().subscribe({ next: l => this.accounts.set(l ?? []), error: () => {} });
    this.supplierService.getSuppliers().subscribe({ next: l => this.suppliers.set(l ?? []), error: () => {} });
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(p => {
      const id = Number(p.get('id'));
      if (id > 0) this.open(id);
      else if (pendingCopy) this.applyCopy();
      else this.reset();
    });
  }

  private blank(): AssetForm {
    return {
      assetCode: '', nameEn: '', nameAr: '', categoryId: null, serialNumber: '', description: '', supplierId: null,
      purchaseDate: isoToday(), depreciationStart: '', cost: null, salvageValue: 0, openingDepreciation: 0,
      method: 'SL', usefulLifeMonths: null, decliningRate: null, locationId: null, employeeId: null, creditAccountId: null, notes: ''
    };
  }

  private reset(): void {
    this.asset.set(null);
    this.copiedFrom.set(null);
    this.form.set(this.blank());
    this.saved.set(JSON.stringify(this.form()));
  }

  private open(id: number): void {
    this.loading.set(true);
    this.service.get(id).subscribe({
      next: (a) => { this.loading.set(false); this.load(a); },
      error: (e) => { this.loading.set(false); this.showError(e); }
    });
  }

  private load(a: Asset): void {
    this.asset.set(a);
    this.copiedFrom.set(null);
    this.form.set({
      assetCode: a.assetCode, nameEn: a.nameEn ?? '', nameAr: a.nameAr ?? '', categoryId: a.categoryId,
      serialNumber: a.serialNumber ?? '', description: a.description ?? '', supplierId: a.supplierId,
      purchaseDate: a.purchaseDate.substring(0, 10), depreciationStart: a.depreciationStart.substring(0, 10),
      cost: a.cost, salvageValue: a.salvageValue, openingDepreciation: a.openingDepreciation, method: a.method,
      usefulLifeMonths: a.usefulLifeMonths, decliningRate: a.decliningRate, locationId: a.locationId, employeeId: a.employeeId,
      creditAccountId: a.creditAccountId, notes: a.notes ?? ''
    });
    this.saved.set(JSON.stringify(this.form()));
  }

  patch(change: Partial<AssetForm>): void {
    this.form.update(f => ({ ...f, ...change }));
  }

  num(raw: string): number | null {
    return raw === '' || raw === null ? null : Number(String(raw).replace(',', '.'));
  }

  // A category picked: its method, useful life and rate become the asset's
  onCategory(id: number | null): void {
    const c = this.categories().find(x => x.categoryId === id);
    this.patch(c ? { categoryId: id, method: c.method, usefulLifeMonths: c.usefulLifeMonths, decliningRate: c.decliningRate } : { categoryId: id });
  }

  // ---- Leaving ----
  private async canLeave(): Promise<boolean> {
    return !this.isDirty() || this.notice.confirm({
      title: this.transloco.translate('assets.messages.discardTitle'),
      message: this.transloco.translate('assets.messages.discardChanges'),
      okText: this.transloco.translate('assets.messages.discardOk'),
    });
  }

  async backToList(): Promise<void> {
    if (await this.canLeave()) this.router.navigate(['/assets']);
  }

  async newAsset(): Promise<void> {
    if (!(await this.canLeave())) return;
    if (this.route.snapshot.paramMap.get('id')) this.router.navigate(['/asset/new']);
    else this.reset();
  }

  // ---- Copy: a new asset with the same details; its own code (auto) and serial number, typed before saving ----
  async copyAsset(): Promise<void> {
    const a = this.asset();
    if (!a || !(await this.canLeave())) return;
    // The asset as saved (changes not saved were discarded above)
    const f: AssetForm = JSON.parse(this.saved());
    pendingCopy = { form: { ...f, assetCode: '', serialNumber: '' }, from: a.assetCode, serial: f.serialNumber.trim() };
    this.router.navigate(['/asset/new']);
  }

  private applyCopy(): void {
    const copy = pendingCopy!;
    pendingCopy = null;
    this.asset.set(null);
    this.saved.set(JSON.stringify(this.blank()));   // unsaved until saved: leaving asks first
    this.form.set(copy.form);
    this.copiedFrom.set(copy.from);
    this.copiedSerial = copy.serial;
    this.notice.say(this.transloco.translate('assets.messages.copied', { code: copy.from }), 'info');
    setTimeout(() => document.getElementById('asset-serial')?.focus());
  }

  // ---- Saving ----
  save(): void {
    if (!this.canEditInfo()) return;
    const f = this.form();
    const msg = (k: string, p?: object) => this.transloco.translate('assets.messages.' + k, p);
    const problems: string[] = [];
    if (!f.nameEn.trim() && !f.nameAr.trim()) problems.push(msg('nameRequired'));
    if (this.copiedFrom()) {
      if (!f.serialNumber.trim()) problems.push(msg('copySerialRequired'));
      else if (this.copiedSerial && f.serialNumber.trim().toLowerCase() === this.copiedSerial.toLowerCase())
        problems.push(msg('copySerialSame', { serial: this.copiedSerial, code: this.copiedFrom() }));
    }
    if (this.isDraft()) {
      if (!f.categoryId) problems.push(msg('chooseCategory'));
      if (!f.locationId) problems.push(msg('chooseLocation'));
      if (!f.purchaseDate) problems.push(msg('purchaseDateRequired'));
      if (!(Number(f.cost) > 0)) problems.push(msg('costRequired'));
      if ((Number(f.salvageValue) || 0) < 0 || (Number(f.salvageValue) || 0) >= (Number(f.cost) || 0)) problems.push(msg('salvageRange'));
      if ((Number(f.openingDepreciation) || 0) < 0 || (Number(f.openingDepreciation) || 0) > (Number(f.cost) || 0) - (Number(f.salvageValue) || 0))
        problems.push(msg('openingRange'));
      if (!(Number(f.usefulLifeMonths) >= 1 && Number(f.usefulLifeMonths) <= 1200)) problems.push(msg('lifeRange'));
      if (f.method === 'DB' && !(Number(f.decliningRate) > 0 && Number(f.decliningRate) <= 100)) problems.push(msg('rateRequired'));
      if (f.depreciationStart && f.purchaseDate && f.depreciationStart < f.purchaseDate) problems.push(msg('startBeforePurchase'));
    }
    if (problems.length) {
      this.notice.warning(msg('checkTitle'), null, problems);
      return;
    }
    const dto: AssetSave = {
      assetCode: f.assetCode.trim() || null, nameEn: f.nameEn.trim() || null, nameAr: f.nameAr.trim() || null,
      categoryId: f.categoryId ?? 0, serialNumber: f.serialNumber.trim() || null, description: f.description.trim() || null,
      supplierId: f.supplierId, purchaseDate: f.purchaseDate || null, depreciationStart: f.depreciationStart || null,
      cost: Number(f.cost) || 0, salvageValue: Number(f.salvageValue) || 0, openingDepreciation: Number(f.openingDepreciation) || 0,
      method: f.method, usefulLifeMonths: Number(f.usefulLifeMonths) || 0, decliningRate: f.method === 'DB' ? Number(f.decliningRate) || null : null,
      locationId: f.locationId ?? 0, employeeId: f.employeeId, creditAccountId: f.creditAccountId, notes: f.notes.trim() || null
    };
    const id = this.asset()?.assetId ?? 0;
    this.run(this.service.save(id, dto), (a) => {
      this.load(a);
      this.notice.say(msg('saved', { code: a.assetCode }), 'success');
      if (id === 0) this.router.navigate(['/asset', a.assetId], { replaceUrl: true });
    });
  }

  async act(action: 'activate' | 'deactivate' | 'cancel'): Promise<void> {
    const a = this.asset();
    if (!a) return;
    if (this.isDirty()) {
      this.notice.say(this.transloco.translate('assets.messages.saveFirst'), 'warning');
      return;
    }
    const key = action === 'activate' && !a.creditAccountId ? 'confirm_activate_noVoucher' : `confirm_${action}`;
    if (!(await this.notice.ask(this.transloco.translate('assets.messages.' + key, { code: a.assetCode, cost: a.cost.toFixed(3) }),
      { danger: action !== 'activate' }))) return;
    this.run(this.service.act(a.assetId, action), (updated) => {
      this.load(updated);
      this.notice.say(this.transloco.translate('assets.messages.done_' + action, { code: updated.assetCode }), 'success');
    });
  }

  // ---- Transfer ----
  openTransfer(): void {
    if (this.isDirty()) {
      this.notice.say(this.transloco.translate('assets.messages.saveFirst'), 'warning');
      return;
    }
    const a = this.asset();
    this.transferForm.set({ transferDate: isoToday(), toLocationId: a?.locationId ?? null, toEmployeeId: a?.employeeId ?? null, notes: '' });
  }

  patchTransfer(change: Partial<TransferForm>): void {
    this.transferForm.update(f => f ? { ...f, ...change } : f);
  }

  submitTransfer(): void {
    const f = this.transferForm();
    const a = this.asset();
    if (!f || !a) return;
    const problems: string[] = [];
    if (!f.transferDate) problems.push(this.transloco.translate('assets.messages.transferDateRequired'));
    if (!f.toLocationId) problems.push(this.transloco.translate('assets.messages.chooseLocation'));
    if (f.toLocationId === a.locationId && (f.toEmployeeId ?? null) === (a.employeeId ?? null))
      problems.push(this.transloco.translate('assets.messages.transferSame'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('assets.messages.checkTitle'), null, problems);
      return;
    }
    this.run(this.service.transfer(a.assetId, { transferDate: f.transferDate, toLocationId: f.toLocationId!, toEmployeeId: f.toEmployeeId, notes: f.notes.trim() || null }),
      (updated) => {
        this.transferForm.set(null);
        this.load(updated);
        this.notice.say(this.transloco.translate('assets.messages.transferred', { code: updated.assetCode }), 'success');
      });
  }

  async undoTransfer(tr: AssetTransfer): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('assets.messages.confirmUndoTransfer', { location: tr.fromLocationName ?? '' }), { danger: true }))) return;
    this.run(this.service.undoTransfer(tr.transferId), (updated) => this.load(updated));
  }

  // ---- Disposal ----
  openDispose(): void {
    if (this.isDirty()) {
      this.notice.say(this.transloco.translate('assets.messages.saveFirst'), 'warning');
      return;
    }
    this.disposeForm.set({ disposalDate: isoToday(), disposalType: 'SALE', proceeds: null, accountId: null, notes: '' });
  }

  patchDispose(change: Partial<DisposeForm>): void {
    this.disposeForm.update(f => f ? { ...f, ...change } : f);
  }

  async submitDispose(): Promise<void> {
    const f = this.disposeForm();
    const a = this.asset();
    if (!f || !a) return;
    const problems: string[] = [];
    if (!f.disposalDate) problems.push(this.transloco.translate('assets.messages.disposalDateRequired'));
    if (f.disposalType === 'SALE' && !(Number(f.proceeds) > 0)) problems.push(this.transloco.translate('assets.messages.proceedsRequired'));
    if (f.disposalType === 'SALE' && !f.accountId) problems.push(this.transloco.translate('assets.messages.proceedsAccountRequired'));
    if (problems.length) {
      this.notice.warning(this.transloco.translate('assets.messages.checkTitle'), null, problems);
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('assets.messages.confirm_dispose_' + f.disposalType, { code: a.assetCode }), { danger: true }))) return;
    this.run(this.service.dispose(a.assetId, {
      disposalDate: f.disposalDate, disposalType: f.disposalType, proceeds: f.disposalType === 'SALE' ? Number(f.proceeds) || 0 : 0,
      accountId: f.disposalType === 'SALE' ? f.accountId : null, notes: f.notes.trim() || null
    }), (updated) => {
      this.disposeForm.set(null);
      this.load(updated);
      this.notice.say(this.transloco.translate('assets.messages.disposed', { code: updated.assetCode }), 'success');
    });
  }

  abs(value: number | null | undefined): number {
    return Math.abs(value ?? 0);
  }

  statusClass(statusId: number): string {
    return statusId === 2 ? 'bg-emerald-100 text-emerald-800' : statusId === 3 ? 'bg-red-100 text-red-700'
      : statusId === 4 ? 'bg-gray-200 text-gray-600' : 'bg-amber-100 text-amber-800';
  }

  private run<T>(request: Observable<T>, done: (result: T) => void): void {
    this.busy.set(true);
    request.subscribe({
      next: (result) => { this.busy.set(false); done(result); },
      error: (err) => { this.busy.set(false); this.showError(err); }
    });
  }

  private showError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return;
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }
}

function isoToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
