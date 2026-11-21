import { ToolbarBack } from '../../../shared/components/toolbar-back/toolbar-back';
import { Component, computed, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { Observable } from 'rxjs';
import { LocationService } from '../../../core/services/location/locationservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { RestaurantService } from '../../../core/services/restaurant/restaurant-service';
import { LanguageService } from '../../../core/i18n/languageservice';
import { ILocation } from '../../../shared/interfaces/location';
import { TouchService } from '../../../shared/components/touch/touch-service';
import { TouchPad } from '../../../shared/components/touch/touch-pad';
import {
  RestaurantMenuItem, RestaurantModifier, RestaurantModifierGroup, RestaurantSettings, RestaurantTable, StockMode
} from '../../../shared/interfaces/restaurant';

type SetupTab = 'tables' | 'modifiers' | 'menu' | 'settings';

// Restaurant > Set-up, four tabs:
//   Tables     the tables of each location (name, area, seats); a table that has checks is switched off, not deleted
//   Options    modifier groups ("Cooking", "Extras") and their options with a price (0 = free)
//   Menu       per product: how a sale takes stock out (from stock / made to order: the ingredients of its recipe /
//              not stocked), its kitchen station, whether it goes to the kitchen, its option groups
//   Settings   the service charge, tip and delivery fee products, printing kitchen tickets at the POS
@Component({
  selector: 'app-restaurant-setup',
  imports: [ToolbarBack, TranslocoDirective, RouterLink, TouchPad],
  templateUrl: './restaurant-setup.html',
})
export class RestaurantSetupPage implements OnInit {
  protected readonly notice = inject(NoticeService);
  private readonly restaurant = inject(RestaurantService);
  private readonly locationService = inject(LocationService);
  private readonly transloco = inject(TranslocoService);
  protected readonly language = inject(LanguageService);
  private readonly touch = inject(TouchService);

  tab = signal<SetupTab>('tables');
  busy = signal(false);

  // ---- Tables ----
  locations = signal<ILocation[]>([]);
  locationId = signal<number | null>(null);
  tables = signal<RestaurantTable[]>([]);
  newTable = signal<RestaurantTable>(this.blankTable());

  // ---- Options ----
  groups = signal<RestaurantModifierGroup[]>([]);
  editing = signal<RestaurantModifierGroup | null>(null);

  // ---- Menu ----
  menu = signal<RestaurantMenuItem[]>([]);
  menuSearch = signal('');
  menuOnlyActive = signal(true);
  changed = signal<Set<number>>(new Set());
  readonly filteredMenu = computed(() => {
    const term = this.menuSearch().trim().toLowerCase();
    return this.menu().filter(m => (!this.menuOnlyActive() || m.isActive) &&
      (!term || (m.productName ?? '').toLowerCase().includes(term) || (m.productCode ?? '').toLowerCase().includes(term)
        || (m.categoryName ?? '').toLowerCase().includes(term)));
  });
  readonly stations = computed(() => [...new Set(this.menu().map(m => (m.kitchenStation ?? '').trim()).filter(s => !!s))].sort());

  // ---- Settings ----
  settings = signal<RestaurantSettings | null>(null);

  ngOnInit(): void {
    this.locationService.getAssigned().subscribe({
      next: (all) => {
        const list = all.filter(l => l.isLeaf !== false);
        this.locations.set(list);
        this.locationId.set(list[0]?.locationId ?? null);
        this.loadTables();
      },
      error: (e) => this.showError(e)
    });
    this.loadGroups();
    this.loadMenu();
    this.restaurant.getSettings().subscribe({ next: (s) => this.settings.set(s), error: (e) => this.showError(e) });
  }

  // ===================== Tables =====================

  private blankTable(): RestaurantTable {
    return { tableId: 0, locationId: 0, tableName: '', areaName: null, seats: 4, sortOrder: 0, isActive: true };
  }

  setLocation(value: string): void {
    this.locationId.set(Number(value) || null);
    this.loadTables();
  }

  loadTables(): void {
    const id = this.locationId();
    if (!id) { this.tables.set([]); return; }
    this.restaurant.getTables(id).subscribe({ next: (l) => this.tables.set(l ?? []), error: (e) => this.showError(e) });
  }

  setTable(id: number, field: keyof RestaurantTable, value: string | number | boolean): void {
    this.tables.update(list => list.map(t => t.tableId === id ? { ...t, [field]: value } : t));
  }

  setNewTable(field: keyof RestaurantTable, value: string | number | boolean): void {
    this.newTable.update(t => ({ ...t, [field]: value }));
  }

  saveTable(table: RestaurantTable): void {
    const locationId = table.tableId ? table.locationId : this.locationId();
    if (!locationId) return;
    if (!table.tableName.trim()) {
      this.notice.say(this.transloco.translate('restaurantSetup.tableNameRequired'), 'warning');
      return;
    }
    this.run(this.restaurant.saveTable({ ...table, locationId, areaName: table.areaName?.trim() || null }), () => {
      if (!table.tableId) this.newTable.set(this.blankTable());
      this.notice.say(this.transloco.translate('restaurantSetup.saved'), 'success');
      this.loadTables();
    });
  }

  async deleteTable(table: RestaurantTable): Promise<void> {
    if (!(await this.notice.ask(this.transloco.translate('restaurantSetup.confirmDeleteTable', { name: table.tableName }), { danger: true }))) return;
    this.run(this.restaurant.deleteTable(table.tableId), () => this.loadTables());
  }

  // Several tables at once: "1-12" makes tables 1 to 12 (with the area and seats of the new-table row)
  async addRange(): Promise<void> {
    const locationId = this.locationId();
    if (!locationId) return;
    const text = await this.touch.ask('text', this.transloco.translate('restaurantSetup.rangePrompt'), '1-10');
    if (!text) return;
    const m = /^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(text);
    if (!m || +m[2] < +m[1] || +m[2] - +m[1] > 100) {
      this.notice.say(this.transloco.translate('restaurantSetup.rangeInvalid'), 'warning');
      return;
    }
    const base = this.newTable();
    const existing = new Set(this.tables().map(t => t.tableName));
    const names = [];
    for (let n = +m[1]; n <= +m[2]; n++) if (!existing.has(String(n))) names.push(String(n));
    this.busy.set(true);
    for (const [i, name] of names.entries()) {
      try {
        await new Promise<void>((resolve, reject) => this.restaurant.saveTable({
          ...base, tableId: 0, locationId, tableName: name, areaName: base.areaName?.trim() || null, sortOrder: +m[1] + i
        }).subscribe({ next: () => resolve(), error: reject }));
      } catch (e) {
        this.showError(e);
        break;
      }
    }
    this.busy.set(false);
    this.loadTables();
  }

  // ===================== Options =====================

  loadGroups(): void {
    this.restaurant.getModifierGroups().subscribe({ next: (l) => this.groups.set(l ?? []), error: (e) => this.showError(e) });
  }

  name(item: { nameEn: string | null; nameAr: string | null }): string {
    return (this.language.current() === 'ar' ? (item.nameAr || item.nameEn) : (item.nameEn || item.nameAr)) ?? '';
  }

  newGroup(): void {
    this.editing.set({ groupId: 0, nameEn: '', nameAr: '', minSelect: 0, maxSelect: 1, sortOrder: this.groups().length + 1, isActive: true,
      modifiers: [this.blankModifier()] });
  }

  editGroup(g: RestaurantModifierGroup): void {
    this.editing.set({ ...g, modifiers: g.modifiers.map(m => ({ ...m })) });
  }

  private blankModifier(): RestaurantModifier {
    return { modifierId: 0, groupId: 0, nameEn: '', nameAr: '', price: 0, sortOrder: 0, isActive: true };
  }

  setGroup(field: keyof RestaurantModifierGroup, value: string | number | boolean): void {
    const g = this.editing();
    if (g) this.editing.set({ ...g, [field]: value });
  }

  setModifier(index: number, field: keyof RestaurantModifier, value: string | number | boolean): void {
    const g = this.editing();
    if (g) this.editing.set({ ...g, modifiers: g.modifiers.map((m, i) => i === index ? { ...m, [field]: value } : m) });
  }

  addModifier(): void {
    const g = this.editing();
    if (g) this.editing.set({ ...g, modifiers: [...g.modifiers, this.blankModifier()] });
  }

  removeModifier(index: number): void {
    const g = this.editing();
    if (g) this.editing.set({ ...g, modifiers: g.modifiers.filter((_, i) => i !== index) });
  }

  moveModifier(index: number, step: number): void {
    const g = this.editing();
    if (!g) return;
    const list = [...g.modifiers];
    const to = index + step;
    if (to < 0 || to >= list.length) return;
    [list[index], list[to]] = [list[to], list[index]];
    this.editing.set({ ...g, modifiers: list });
  }

  saveGroup(): void {
    const g = this.editing();
    if (!g) return;
    const modifiers = g.modifiers.filter(m => (m.nameEn ?? '').trim() || (m.nameAr ?? '').trim());
    this.run(this.restaurant.saveModifierGroup({ ...g, modifiers }), () => {
      this.notice.say(this.transloco.translate('restaurantSetup.saved'), 'success');
      this.editing.set(null);
      this.loadGroups();
    });
  }

  async deleteGroup(g: RestaurantModifierGroup): Promise<void> {
    const question = this.transloco.translate(g.products ? 'restaurantSetup.confirmDeleteGroupUsed' : 'restaurantSetup.confirmDeleteGroup',
      { name: this.name(g), count: g.products ?? 0 });
    if (!(await this.notice.ask(question, { danger: true }))) return;
    this.run(this.restaurant.deleteModifierGroup(g.groupId), () => {
      if (this.editing()?.groupId === g.groupId) this.editing.set(null);
      this.loadGroups();
      this.loadMenu();
    });
  }

  // ===================== Menu =====================

  loadMenu(): void {
    this.restaurant.getMenu().subscribe({
      next: (l) => { this.menu.set(l ?? []); this.changed.set(new Set()); },
      error: (e) => this.showError(e)
    });
  }

  setMenu(productId: number, field: 'stockMode' | 'kitchenStation' | 'sendToKitchen', value: string | number | boolean): void {
    this.menu.update(list => list.map(m => m.productId === productId ? { ...m, [field]: value } : m));
    this.changed.update(s => new Set(s).add(productId));
  }

  toggleMenuGroup(productId: number, groupId: number): void {
    this.menu.update(list => list.map(m => m.productId !== productId ? m
      : { ...m, groupIds: m.groupIds.includes(groupId) ? m.groupIds.filter(g => g !== groupId) : [...m.groupIds, groupId] }));
    this.changed.update(s => new Set(s).add(productId));
  }

  saveMenuItem(item: RestaurantMenuItem): void {
    if (item.stockMode === 1 && !item.hasRecipe) {
      this.notice.say(this.transloco.translate('restaurantSetup.needsRecipe', { name: item.productName }), 'warning');
      return;
    }
    this.run(this.restaurant.saveMenuItem(item), () => {
      this.changed.update(s => { const n = new Set(s); n.delete(item.productId); return n; });
      this.notice.say(this.transloco.translate('restaurantSetup.saved'), 'success');
    });
  }

  stockModes: StockMode[] = [0, 1, 2];

  // ===================== Settings =====================

  setSettings(field: keyof RestaurantSettings, value: string | number | boolean | null): void {
    const s = this.settings();
    if (s) this.settings.set({ ...s, [field]: value });
  }

  // The products the charges can be sold as (any product; it is marked "not stocked" when the settings are saved)
  readonly productOptions = computed(() => this.menu().filter(m => m.isActive));

  saveSettings(): void {
    const s = this.settings();
    if (!s) return;
    this.run(this.restaurant.saveSettings(s), (saved) => {
      this.settings.set(saved);
      this.loadMenu();
      this.notice.say(this.transloco.translate('restaurantSetup.saved'), 'success');
    });
  }

  // ===================== Helpers =====================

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
