import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { ScaleDepartment, ScaleSettings, Settingsservice, ShopSettings, TaxClass, TaxSettings, TreeLevelSetting, TreeName } from '../../core/services/settings/settingsservice';
import { LocationService } from '../../core/services/location/locationservice';
import { ILocation } from '../../shared/interfaces/location';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { NonNegative } from '../../shared/directives/non-negative';
import { SearchSelect } from '../../shared/components/search-select/search-select';
import { SearchOptionsPipe } from '../../shared/components/search-select/search-options.pipe';
import { DecimalSettings, DecimalsService } from '../../core/services/settings/decimals-service';
import { ReceivingProductType } from '../../core/services/settings/settingsservice';

import { NoticeService } from '../../core/services/notice/notice-service';
import { WhatsAppSettingsPanel } from './whatsapp-settings/whatsapp-settings';
import { StockAlertSettingsPanel } from './stockalert-settings/stockalert-settings';
import { VoucherPaymentMethodsPanel } from './voucher-payment-methods/voucher-payment-methods';
import { PaymentMethodsPanel } from './payment-methods/payment-methods';
import { ChequeNumbersPanel } from './cheque-numbers/cheque-numbers';
import { ClosingAccountPanel } from './closing-account/closing-account';
import { StatementAccountsPanel } from './statement-accounts/statement-accounts';
import { ToolbarBack } from '../../shared/components/toolbar-back/toolbar-back';
// Which settings a page shows: the common ones (Administration > Settings) or one module's (its own menu)
export type SettingsGroup = 'common' | 'products' | 'purchasing' | 'inventory' | 'sales' | 'shop' | 'accounting';

interface TreeLevelRow {
  tree: TreeName;
  maxLevels: number;      // edited value, 0 = unlimited
  currentDepth: number;   // deepest level that exists now
}

// One page, several menu entries (route data "group"; the "settings" permission on each):
//   common      /settings              tree levels, decimal places, taxes, mail server, WhatsApp
//   products    /products/settings     scale stickers and departments
//   purchasing  /purchasing/settings   the product types each receiving type accepts
//   inventory   /inventory/settings    stock alerts (expiry window, daily e-mail)
//   sales       /sales/settings        the till's payment methods
//   shop        /shop/settings         the online shop
//   accounting  /accounting/settings   receipt / payment voucher methods, cheque numbers
@Component({
  selector: 'app-settings',
  imports: [ToolbarBack, SearchSelect, SearchOptionsPipe, TranslocoDirective, NonNegative, WhatsAppSettingsPanel, StockAlertSettingsPanel, PaymentMethodsPanel, VoucherPaymentMethodsPanel, ChequeNumbersPanel, ClosingAccountPanel, StatementAccountsPanel],
  templateUrl: './settings.html',
})
export class Settings implements OnInit {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  private readonly settingsService = inject(Settingsservice);
  private readonly userStateService = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly locationService = inject(LocationService);
  readonly group: SettingsGroup = (inject(ActivatedRoute).snapshot.data['group'] as SettingsGroup) ?? 'common';

  rows = signal<TreeLevelRow[]>([]);
  isLoading = signal(false);
  isSaving = signal(false);
  loadFailed = signal(false);

  // ---- Online shop ----
  shop = signal<ShopSettings>({ shopLocationId: null, shippingFee: 0, freeShippingFrom: 0 });
  shopLocations = signal<ILocation[]>([]);     // last-level locations of the type Online Store (its prices are the online prices)
  readonly shopLocationInvalid = computed(() => {
    const id = this.shop().shopLocationId;
    return !!id && this.shopLocationsLoaded() && !this.shopLocations().some(l => l.locationId === id);
  });
  private readonly shopLocationsLoaded = signal(false);
  isSavingShop = signal(false);

  // ---- Scale stickers (products sold by weight) ----
  scale = signal<ScaleSettings>({ prefixes: '21,22,23,24,25,26,27,28,29', itemCodeLength: 5, valueType: 'WEIGHT', priceDecimals: 3 });
  isSavingScale = signal(false);

  // ---- Receiving: the product types each receiving type accepts (each must accept at least one) ----
  receivingMatrix = signal<ReceivingProductType[]>([]);
  isSavingReceiving = signal(false);
  readonly matrixReceivingTypes = computed(() => distinct(this.receivingMatrix().map(r => ({ id: r.receivingTypeId, name: r.receivingTypeName ?? '' }))));
  readonly matrixProductTypes = computed(() => distinct(this.receivingMatrix().map(r => ({ id: r.productTypeId, name: r.productTypeName ?? '' }))));

  loadReceivingTypes(): void {
    this.settingsService.getReceivingProductTypes().subscribe({
      next: (rows) => this.receivingMatrix.set(rows ?? []),
      error: (err) => console.error('Failed to load the receiving settings', err)
    });
  }

  isAccepted(receivingTypeId: number, productTypeId: number): boolean {
    return this.receivingMatrix().some(r => r.receivingTypeId === receivingTypeId && r.productTypeId === productTypeId && r.allowed);
  }

  setAccepted(receivingTypeId: number, productTypeId: number, allowed: boolean): void {
    this.receivingMatrix.update(rows => rows.map(r =>
      r.receivingTypeId === receivingTypeId && r.productTypeId === productTypeId ? { ...r, allowed } : r));
  }

  saveReceivingTypes(): void {
    this.isSavingReceiving.set(true);
    this.settingsService.saveReceivingProductTypes(this.receivingMatrix()).subscribe({
      next: (rows) => {
        this.isSavingReceiving.set(false);
        this.receivingMatrix.set(rows ?? []);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => {
        this.isSavingReceiving.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  // ---- Decimal places of prices (sell / purchase: 0..3, average cost: 0..6) ----
  private readonly decimalsService = inject(DecimalsService);
  readonly decimalFields: { key: keyof DecimalSettings; options: number[] }[] = [
    { key: 'sellPriceDecimals', options: [0, 1, 2, 3] },
    { key: 'purchasePriceDecimals', options: [0, 1, 2, 3] },
    { key: 'costDecimals', options: [0, 1, 2, 3, 4, 5, 6] },
  ];
  decimalsDraft = signal<DecimalSettings>({ ...this.decimalsService.settings() });
  // the saved settings, once they have loaded (and after saving)
  private readonly syncDecimals = effect(() => this.decimalsDraft.set({ ...this.decimalsService.settings() }));
  isSavingDecimals = signal(false);

  setDecimals(key: keyof DecimalSettings, value: number): void {
    this.decimalsDraft.update(d => ({ ...d, [key]: value }));
  }

  // 1234.5678 with that many decimals
  example(decimals: number): string {
    return (1234.5678).toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  }

  saveDecimals(): void {
    this.isSavingDecimals.set(true);
    this.decimalsService.save(this.decimalsDraft()).subscribe({
      next: (saved) => {
        this.isSavingDecimals.set(false);
        this.decimalsDraft.set({ ...saved });
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => {
        this.isSavingDecimals.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
  // The digits left for the value with the longest prefix (12 digits before the check digit)
  scaleValueDigits(): number {
    const longest = Math.max(1, ...this.scale().prefixes.split(/[,; ]+/).filter(p => p).map(p => p.length));
    return 12 - longest - (this.scale().itemCodeLength || 0);
  }

  loadScale(): void {
    this.settingsService.getScale().subscribe({
      next: (s) => this.scale.set(s),
      error: (err) => console.error('Failed to load the scale settings', err)
    });
    this.loadDepartments();
  }

  // ---- Scale departments: the number builds the PLUs (department 1: 10001, 10002 ...) ----
  departments = signal<ScaleDepartment[]>([]);
  newDepartment = signal<ScaleDepartment>({ scaleDepartmentId: 1, nameEn: '', nameAr: '', isActive: true });

  loadDepartments(): void {
    this.settingsService.getScaleDepartments().subscribe({
      next: (list) => {
        this.departments.set(list);
        const next = list.length ? Math.max(...list.map(d => d.scaleDepartmentId)) + 1 : 1;
        this.newDepartment.set({ scaleDepartmentId: Math.min(next, 99), nameEn: '', nameAr: '', isActive: true });
      },
      error: (err) => console.error('Failed to load the scale departments', err)
    });
  }

  setDepartment(id: number, field: 'nameEn' | 'nameAr' | 'isActive', value: string | boolean): void {
    this.departments.update(list => list.map(d => d.scaleDepartmentId === id ? { ...d, [field]: value } : d));
  }

  setNewDepartment(field: 'scaleDepartmentId' | 'nameEn' | 'nameAr', value: string): void {
    this.newDepartment.update(d => ({ ...d, [field]: field === 'scaleDepartmentId' ? Number(value) || 0 : value }));
  }

  saveDepartment(department: ScaleDepartment): void {
    this.settingsService.saveScaleDepartment(department).subscribe({
      next: () => this.loadDepartments(),
      error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  async deleteDepartment(department: ScaleDepartment): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('settings.scale.confirmDeleteDepartment', { id: department.scaleDepartmentId }), { danger: true }))) return;
    this.settingsService.deleteScaleDepartment(department.scaleDepartmentId).subscribe({
      next: () => this.loadDepartments(),
      error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  setScale<K extends keyof ScaleSettings>(field: K, value: ScaleSettings[K]): void {
    this.scale.update(s => ({ ...s, [field]: value }));
  }

  saveScale(): void {
    this.isSavingScale.set(true);
    this.settingsService.saveScale(this.scale()).subscribe({
      next: () => {
        this.isSavingScale.set(false);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
        this.loadScale();
      },
      error: (err) => {
        this.isSavingScale.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  // ---- Taxes: off until switched on; the classes are the rates products take ----
  tax = signal<TaxSettings>({ enabled: false, pricesInclude: true, defaultClassId: null, taxNumber: null });
  taxClasses = signal<TaxClass[]>([]);
  newTaxClass = signal<TaxClass>(emptyTaxClass());
  isSavingTax = signal(false);
  readonly activeTaxClasses = computed(() => this.taxClasses().filter(c => c.isActive));

  loadTax(): void {
    this.settingsService.getTax().subscribe({
      next: (s) => this.tax.set(s),
      error: (err) => console.error('Failed to load the tax settings', err)
    });
    this.loadTaxClasses();
  }

  loadTaxClasses(): void {
    this.settingsService.getTaxClasses().subscribe({
      next: (list) => { this.taxClasses.set(list ?? []); this.newTaxClass.set(emptyTaxClass()); },
      error: (err) => console.error('Failed to load the tax classes', err)
    });
  }

  setTax<K extends keyof TaxSettings>(field: K, value: TaxSettings[K]): void {
    this.tax.update(s => ({ ...s, [field]: value }));
  }

  saveTax(): void {
    this.isSavingTax.set(true);
    this.settingsService.saveTax(this.tax()).subscribe({
      next: (saved) => {
        this.isSavingTax.set(false);
        this.tax.set(saved);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
      },
      error: (err) => {
        this.isSavingTax.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  setTaxClass(id: number, field: 'code' | 'nameEn' | 'nameAr' | 'rate' | 'isActive', value: string | number | boolean): void {
    const apply = (c: TaxClass): TaxClass => ({ ...c, [field]: field === 'rate' ? Math.max(0, Number(value) || 0) : value });
    if (id === 0) this.newTaxClass.update(apply);
    else this.taxClasses.update(list => list.map(c => c.taxClassId === id ? apply(c) : c));
  }

  saveTaxClass(taxClass: TaxClass): void {
    this.settingsService.saveTaxClass(taxClass).subscribe({
      next: () => this.loadTaxClasses(),
      error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  async deleteTaxClass(taxClass: TaxClass): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('settings.tax.confirmDelete', { name: taxClass.nameEn || taxClass.nameAr || '' }), { danger: true }))) return;
    this.settingsService.deleteTaxClass(taxClass.taxClassId).subscribe({
      next: () => this.loadTaxClasses(),
      error: (err) => this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error')
    });
  }

  ngOnInit(): void {
    switch (this.group) {
      case 'common': this.load(); this.loadTax(); break;
      case 'products': this.loadScale(); break;
      case 'purchasing': this.loadReceivingTypes(); break;
      case 'shop': this.loadShop(); break;
    }
  }

  loadShop(): void {
    this.settingsService.getShop().subscribe({
      next: (s) => this.shop.set(s),
      error: (err) => console.error('Failed to load the shop settings', err)
    });
    this.locationService.getAll().subscribe({
      next: (all) => {
        // Online Store locations (location type 1) without sub-locations
        this.shopLocations.set(all.filter(l => l.isLeaf !== false && l.locationTypeId === 1));
        this.shopLocationsLoaded.set(true);
      },
      error: (err) => console.error('Failed to load locations', err)
    });
  }

  setShop(field: 'shopLocationId' | 'shippingFee' | 'freeShippingFrom', value: string | number | null): void {
    const n = value === '' || value === null ? null : Number(value);
    this.shop.update(s => field === 'shopLocationId'
      ? { ...s, shopLocationId: n }
      : { ...s, [field]: Math.max(0, n ?? 0) });
  }

  saveShop(): void {
    this.isSavingShop.set(true);
    this.settingsService.saveShop(this.shop()).subscribe({
      next: () => {
        this.isSavingShop.set(false);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
        this.loadShop();
      },
      error: (err) => {
        this.isSavingShop.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }

  load(): void {
    this.isLoading.set(true);
    this.loadFailed.set(false);
    this.settingsService.getTreeLevels().subscribe({
      next: (settings: TreeLevelSetting[]) => {
        const row = (tree: TreeName): TreeLevelRow => {
          const s = settings.find(x => x.treeName === tree);
          return { tree, maxLevels: s?.maxLevels ?? 0, currentDepth: s?.currentDepth ?? 0 };
        };
        this.rows.set([row('Category'), row('Location')]);
        this.isLoading.set(false);
      },
      error: (err) => {
        console.error('Failed to load settings', err);
        this.loadFailed.set(true);
        this.isLoading.set(false);
      }
    });
  }

  setMaxLevels(tree: TreeName, value: string): void {
    const maxLevels = Math.max(0, Math.floor(Number(value) || 0));
    this.rows.update(rows => rows.map(r => r.tree === tree ? { ...r, maxLevels } : r));
  }

  // A limit below the levels that already exist would leave deeper branches than allowed
  isBelowCurrent(row: TreeLevelRow): boolean {
    return row.maxLevels > 0 && row.maxLevels < row.currentDepth;
  }

  save(): void {
    const rows = this.rows();
    const invalid = rows.find(r => this.isBelowCurrent(r));
    if (invalid) {
      this.notice.say(this.transloco.translate('settings.messages.belowCurrent', {
        tree: this.transloco.translate('settings.trees.' + invalid.tree),
        depth: invalid.currentDepth
      }), 'warning');
      return;
    }

    const category = rows.find(r => r.tree === 'Category')?.maxLevels ?? 0;
    const location = rows.find(r => r.tree === 'Location')?.maxLevels ?? 0;
    const userId = this.userStateService.currentUser()?.userId ?? '';

    this.isSaving.set(true);
    this.settingsService.saveTreeLevels(category, location, userId).subscribe({
      next: () => {
        this.isSaving.set(false);
        this.notice.say(this.transloco.translate('settings.messages.saved'), 'success');
        this.load();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
      }
    });
  }
}

function emptyTaxClass(): TaxClass {
  return { taxClassId: 0, code: '', nameEn: '', nameAr: '', rate: 0, isActive: true };
}

// The rows of the matrix: each id once, in the order they come
function distinct(items: { id: number; name: string }[]): { id: number; name: string }[] {
  const seen = new Set<number>();
  return items.filter(i => !seen.has(i.id) && !!seen.add(i.id));
}
