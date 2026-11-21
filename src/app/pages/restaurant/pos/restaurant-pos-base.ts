import { WhatsAppService } from '../../../core/services/whatsapp/whatsapp-service';
import { afterNextRender, computed, DestroyRef, Directive, effect, HostListener, inject, signal, untracked } from '@angular/core';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged, filter, catchError, of, forkJoin, firstValueFrom } from 'rxjs';
import { OrderDto, PaymentMethod } from '../../../shared/dto/order-dto';
import { LanguageService } from '../../../core/i18n/languageservice';
import { printPdf } from '../../../shared/utils/print-pdf';
import { escapeHtml, printHtml } from '../../../shared/utils/print-html';
import { Order } from '../../../core/services/order/order';
import { ICustomer } from '../../../shared/interfaces/customer';
import { Customerservice } from '../../../core/services/customer/customerservice';
import { TranslocoService } from '@jsverse/transloco';
import { Productservice } from '../../../core/services/product/productservice';
import { LocationService } from '../../../core/services/location/locationservice';
import { UserStateService } from '../../../core/services/auth/user-state-service';
import { ILocation } from '../../../shared/interfaces/location';
import { Stockservice } from '../../../core/services/Inventory/stockservice';
import { Settingsservice, TaxSettings } from '../../../core/services/settings/settingsservice';
import { lineTaxes } from '../../../shared/utils/tax';
import { applyOffers, offersOn, PosOffer } from '../../../shared/utils/offers';
import { offerSummary } from '../../offers/offer-summary';
import { OfferService } from '../../../core/services/sales/offerservice';
import { NoticeService } from '../../../core/services/notice/notice-service';
import { PosTerminalService } from '../../../core/services/pos/pos-terminal-service';
import { TouchService } from '../../../shared/components/touch/touch-service';
import { RestaurantService } from '../../../core/services/restaurant/restaurant-service';
import { LoyaltyService } from '../../../core/services/sales/loyaltyservice';
import { LoyaltyPosMember } from '../../../shared/interfaces/loyalty';
import { PosCatalogItem } from '../../../shared/interfaces/pos-catalog-item';
import {
  ChosenModifier, KitchenFireLine, RestaurantCart, RestaurantCartItem, RestaurantCheck, RestaurantMenuItem,
  RestaurantModifierGroup, RestaurantPosMenu, RestaurantSettings, RestaurantTable, RestaurantTicketRef, ServiceType, StockMode
} from '../../../shared/interfaces/restaurant';

// The check on screen: a table (dine-in), a takeaway or a delivery. checkId 0 = not saved yet.
export interface OpenCheck {
  checkId: number;
  version: number;
  serviceType: ServiceType;
  tableId: number | null;
  tableName: string | null;
  guests: number | null;
  label: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
}

// The options dialog of a dish: the groups of the product, what is picked in each, the note
export interface ModifierDialog {
  line: RestaurantCartItem;            // the line as it will be added (or the line being changed)
  groups: RestaurantModifierGroup[];
  picked: Record<number, number[]>;    // group id -> modifier ids
  note: string;
  editLineId: string | null;           // changing a line already in the check
}

// Everything the restaurant POS does with a check. Copied from the retail POS (pages/pos/pos-base.ts) - location
// and stock, discounts and the role's limit, customer, payments, receipt - and changed for a restaurant: the floor
// of tables and open checks instead of held carts, dishes with options and notes, sending new lines to the kitchen,
// the service charge / delivery fee / tip lines, and paying a check (api/restaurant). The retail POS is not changed.
@Directive()
export abstract class RestaurantPosBase {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  productService = inject(Productservice);
  orderService = inject(Order);
  customerService = inject(Customerservice);
  protected readonly restaurant = inject(RestaurantService);
  protected readonly transloco = inject(TranslocoService);
  private readonly locationService = inject(LocationService);
  private readonly userState = inject(UserStateService);
  private readonly stockService = inject(Stockservice);
  protected readonly language = inject(LanguageService);
  private readonly settingsService = inject(Settingsservice);
  private readonly offerService = inject(OfferService);
  private readonly destroyRef = inject(DestroyRef);
  // The web POS terminal of the location (its receipt settings); turned off: the POS shows it (PosTerminalGate)
  protected readonly terminalService = inject(PosTerminalService);
  // Touch mode: the on-screen pad types into the fields, bigger buttons (shared/components/touch)
  protected readonly touch = inject(TouchService);
  readonly terminal = this.terminalService.terminal;

  // ---- Menu settings of the restaurant (Restaurant > Set-up): stock mode, station, options, charges ----
  readonly posMenu = signal<RestaurantPosMenu | null>(null);
  readonly settings = computed<RestaurantSettings | null>(() => this.posMenu()?.settings ?? null);
  private readonly menuByProduct = computed(() => new Map((this.posMenu()?.items ?? []).map(i => [i.productId, i])));
  private readonly groupsById = computed(() => new Map((this.posMenu()?.groups ?? []).map(g => [g.groupId, g])));
  private readonly groupsByProduct = computed(() => {
    const map = new Map<number, RestaurantModifierGroup[]>();
    for (const pg of this.posMenu()?.productGroups ?? []) {
      const g = this.groupsById().get(pg.groupId);
      if (!g || !g.modifiers.length) continue;
      map.set(pg.productId, [...(map.get(pg.productId) ?? []), g]);
    }
    return map;
  });

  menuItem(productId: number): RestaurantMenuItem | undefined {
    return this.menuByProduct().get(productId);
  }

  stockModeOf(productId: number): StockMode {
    return this.menuItem(productId)?.stockMode ?? 0;
  }

  modifierGroupsOf(productId: number): RestaurantModifierGroup[] {
    return this.groupsByProduct().get(productId) ?? [];
  }

  // The selling units of the location (with their tax rate): the charge lines are priced from them
  readonly catalog = signal<PosCatalogItem[]>([]);
  readonly catalogLoaded = signal(false);
  private readonly baseUnitByProduct = computed(() => {
    const map = new Map<number, PosCatalogItem>();
    for (const c of this.catalog()) {
      const current = map.get(c.productId);
      if (!current || c.unitFactor < current.unitFactor) map.set(c.productId, c);
    }
    return map;
  });

  protected loadPosMenu(): void {
    this.restaurant.getPosMenu().subscribe({
      next: (menu) => this.posMenu.set(menu),
      error: (err) => { console.error('Failed to load the restaurant menu', err); this.showApiError(err); }
    });
  }

  protected loadCatalog(): void {
    const locationId = this.locationId();
    this.productService.productPosCatalog(locationId).subscribe({
      next: (items) => {
        if (this.locationId() !== locationId) return;
        this.catalog.set(items);
        this.catalogLoaded.set(true);
      },
      error: (err) => {
        this.catalogLoaded.set(true);
        console.error('Failed to load the POS catalog', err);
      }
    });
  }

  // ---- Offers (Products > Offers) of the till's location: worked out as the server does (shared/utils/offers.ts) ----
  readonly offers = signal<PosOffer[]>([]);

  protected loadOffers(): void {
    const id = this.locationId();
    if (!id) { this.offers.set([]); return; }
    this.offerService.posList(id).subscribe({
      next: (list) => this.offers.set(list ?? []),
      error: (err) => { this.offers.set([]); console.error('Failed to load the offers', err); }
    });
  }

  // A line takes part when it is sold by the piece (base unit), not by weight, not at a special price and
  // has no discount of the cashier
  private offerEligible(item: RestaurantCartItem): boolean {
    return !this.isSpecial(item) && !item.isWeighed && (item.factor ?? 1) === 1 && this.lineDiscount(item) === 0
      && item.qty === Math.floor(item.qty);
  }

  // Over the dishes only (the service charge, delivery fee and tip lines never get an offer)
  readonly offerResults = computed(() => {
    const items = this.cartItems();
    if (!this.offers().length || !items.length) return items.map(() => ({ discount: 0, offerId: null as number | null }));
    return applyOffers(this.offers(),
      items.map(i => ({ productId: i.id, qty: i.qty, price: i.price, eligible: this.offerEligible(i) })), this.today());
  });

  // What the offer took off the line, and its name
  offerDiscount(item: RestaurantCartItem): number {
    const index = this.cartItems().indexOf(item);
    return index >= 0 ? this.offerResults()[index]?.discount ?? 0 : 0;
  }

  offerName(item: RestaurantCartItem): string | null {
    const index = this.cartItems().indexOf(item);
    const id = index >= 0 ? this.offerResults()[index]?.offerId : null;
    const offer = id ? this.offers().find(o => o.offerId === id) : undefined;
    if (!offer) return null;
    return (this.transloco.getActiveLang() === 'ar' ? (offer.nameAr || offer.nameEn) : (offer.nameEn || offer.nameAr)) ?? null;
  }

  readonly offerDiscounts = computed(() => round3(this.offerResults().reduce((sum, r) => sum + r.discount, 0)));

  // The first offer (by priority) running today on each product, for the product tiles
  private readonly offerByProduct = computed(() => {
    const map = new Map<number, PosOffer>();
    for (const o of offersOn(this.offers(), this.today())) {
      for (const id of [...o.buyProductIds, ...o.getProductIds]) if (!map.has(id)) map.set(id, o);
    }
    return map;
  });

  // The offer a unit can get: sold by the piece (base unit), not by weight, not at a special price
  offerFor(productId: number, factor?: number | null, isWeighed?: boolean | null, priceSource?: string | null): PosOffer | null {
    if ((factor ?? 1) !== 1 || isWeighed || priceSource === 'S') return null;
    return this.offerByProduct().get(productId) ?? null;
  }

  offerLabel(offer: PosOffer): string {
    return (this.transloco.getActiveLang() === 'ar' ? (offer.nameAr || offer.nameEn) : (offer.nameEn || offer.nameAr)) ?? '';
  }

  offerRule(offer: PosOffer): string {
    return offerSummary(this.transloco, offer);
  }

  private today(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }

  // Taxes (Settings > Taxes): off, or prices that include the tax, or the tax added on top
  readonly taxSettings = signal<TaxSettings>({ enabled: false, pricesInclude: true, defaultClassId: null, taxNumber: null });
  readonly taxAdded = computed(() => this.taxSettings().enabled && !this.taxSettings().pricesInclude);

  // Where the sale is made: one of the cashier's assigned locations (all for an Admin).
  // With one location it is picked automatically; the last choice is remembered per user.
  locations = signal<ILocation[]>([]);
  locationId = signal<number | null>(null);
  locationsLoaded = signal(false);

  // Stock on hand at the selected location per product, in base units (products sold from stock only;
  // a dish made to order takes its ingredients, checked by the API when the check is paid)
  stockByItem = signal<Map<number, number>>(new Map());
  stockLoaded = signal(false);
  isSaving = signal(false);
  isPrinting = signal(false);

  // ---- Payment: taken before the check is paid; the payments must cover the total ----
  paymentMethods = signal<PaymentMethod[]>([]);
  payMethodId = signal<number | null>(null);
  tendered = signal<number | null>(null);      // what the customer hands over for this payment
  payments = signal<PaymentLine[]>([]);
  change = signal(0);                          // cash to give back (not recorded as paid)

  readonly paid = computed(() => round3(this.payments().reduce((sum, p) => sum + p.amount, 0)));
  readonly remaining = computed(() => round3(this.total() - this.paid()));
  // What the customer handed over (the paid part plus the change)
  readonly received = computed(() => round3(this.payments().reduce((sum, p) => sum + (p.received ?? p.amount), 0)));
  readonly isFullyPaid = computed(() => this.cartItems().length > 0 && Math.abs(this.remaining()) < 0.0005);
  // The payment dialog (Pay / F9) and the check paid last, with the change to give back (shown on the floor)
  readonly payOpen = signal(false);
  readonly lastSale = signal<{ id: number; total: number; change: number } | null>(null);

  barcodeControl = new FormControl('', { nonNullable: true });
  // The dishes of the check (the service charge, delivery fee and tip are added by chargeLines)
  cartItems = signal<RestaurantCartItem[]>([]);
  // The last order paid at this till: its receipt can be printed again
  lastSavedOrderId = signal<number | null>(null);

  // ---- The floor: tables and open checks of the location ----
  mode = signal<'floor' | 'order'>('floor');
  tables = signal<RestaurantTable[]>([]);
  checks = signal<RestaurantCheck[]>([]);
  floorLoaded = signal(false);
  check = signal<OpenCheck | null>(null);
  // Something changed since the check was loaded or saved (lines, guests, table, customer ...)
  dirty = signal(false);
  // Lines taken off after the kitchen had them: sent as VOIDs with the next save
  private voidedSent = signal<KitchenFireLine[]>([]);
  tip = signal<number | null>(null);

  // dd-MM-yyyy HH:mm (the system's date format, whatever the computer's regional settings)
  currentDate = computed(() => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });

  // Customer related signals
  customerSearchControl = new FormControl('');
  availableCustomers = signal<ICustomer[]>([]);
  customerSearchResults = signal<ICustomer[]>([]);
  selectedCustomerIndex = signal<number>(-1);
  selectedCustomer = signal<ICustomer | null>(null);

  private walkInCustomer: ICustomer = {
    customerId: 0,
    customerName: 'Walk-in Customer',
    email: '',
    phone: '',
    customerAddress: '',
    customerStatusId: 1,
    notes: 'Walk-in customer'
  };

  constructor() {
    // The till stays signed in for the whole shift
    this.userState.startTillSession();
    // Walk-in until a customer is chosen (also while the customer list is still loading)
    this.selectedCustomer.set(this.walkInCustomer);

    // The customer's loyalty membership: the tier's discount and the points (app-pos-member)
    effect(() => {
      const c = this.selectedCustomer();
      untracked(() => this.loadMember(c?.customerId ?? 0));
    });

    // The terminal of the location is known (or changed): its default customer is the start one
    effect(() => {
      const t = this.terminal();
      if (!t) return;
      untracked(() => this.useStartCustomer());
    });
    afterNextRender(() => this.focusBarcode());

    this.settingsService.getTax().subscribe({
      next: (s) => this.taxSettings.set(s),
      error: (err) => console.error('Failed to load the tax settings', err)
    });

    this.orderService.getPaymentMethods().subscribe({
      next: (methods) => {
        this.paymentMethods.set(methods);
        this.payMethodId.set(methods[0]?.paymentMethodId ?? null);
      },
      error: (err) => console.error('Failed to load payment methods', err)
    });

    this.loadPosMenu();

    this.locationService.getAssigned().subscribe({
      next: (all) => {
        // Sales are made at last-level locations only
        const locations = all.filter(l => l.isLeaf !== false);
        this.locations.set(locations);
        const remembered = this.rememberedLocationId();
        const pick = locations.find(l => l.locationId === remembered) ?? locations[0];
        this.locationId.set(pick?.locationId ?? null);
        this.terminalService.check(this.locationId());
        this.locationsLoaded.set(true);
        this.locationChanged();
      },
      error: (err) => {
        console.error('Failed to load locations', err);
        this.locationsLoaded.set(true);
        this.locationChanged();
      }
    });

    // Load all customers on init and set default to Walk-in
    this.customerService.customerGetAll().subscribe({
      next: (customers) => {
        this.availableCustomers.set(customers);
        this.selectedCustomer.set(this.selectedCustomer() ?? this.walkInCustomer);
        this.useStartCustomer();
      },
      error: (err) => {
        console.error('Failed to load customers', err);
        this.selectedCustomer.set(this.selectedCustomer() ?? this.walkInCustomer);
      }
    });

    // Customer search subscription
    this.customerSearchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      filter(val => (val?.length ?? 0) > 0)
    ).subscribe((val) => {
      const searchTerm = val?.toLowerCase() ?? '';
      if (searchTerm.length === 0) {
        this.customerSearchResults.set([]);
      } else {
        // Null-safe: a customer without a phone or e-mail must not break the search
        const filtered = this.availableCustomers().filter(c =>
          !this.isWalkInRecord(c) && (
            (c.customerName ?? '').toLowerCase().includes(searchTerm) ||
            (c.phone ?? '').includes(searchTerm) ||
            (c.email ?? '').toLowerCase().includes(searchTerm))
        );
        const walkInNames = [this.walkInCustomer.customerName, this.transloco.translate('pos.walkInCustomer')].map(n => n.toLowerCase());
        const walkIn = walkInNames.some(n => n.includes(searchTerm)) ? [this.walkInCustomer] : [];
        this.customerSearchResults.set([...walkIn, ...filtered]);
      }
      this.selectedCustomerIndex.set(-1);
    });

    // The floor follows the other tills and the kitchen (new checks, tickets ready)
    const timer = setInterval(() => {
      if (this.mode() === 'floor' && !document.hidden) this.loadFloor();
    }, 15_000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  handleCustomerKeyDown(event: KeyboardEvent) {
    const results = this.customerSearchResults();
    // Nothing matches: a loyalty card no. (or a member's phone) typed or scanned
    if (results.length === 0) {
      const code = (this.customerSearchControl.value ?? '').trim();
      if (event.key === 'Enter' && code) {
        this.findMemberCard(code).then(found => {
          if (!found) this.notice.say(this.transloco.translate('pos.loyalty.notFound'), 'warning');
        });
      }
      return;
    }
    if (event.key === 'Escape') {
      this.customerSearchResults.set([]);
      this.customerSearchControl.setValue('', { emitEvent: false });
      return;
    }
    if (event.key === 'ArrowDown') {
      this.selectedCustomerIndex.update(i => (i < results.length - 1 ? i + 1 : i));
      event.preventDefault();
    } else if (event.key === 'ArrowUp') {
      this.selectedCustomerIndex.update(i => (i > 0 ? i - 1 : i));
      event.preventDefault();
    } else if (event.key === 'Enter') {
      if (this.selectedCustomerIndex() !== -1) {
        this.selectCustomer(results[this.selectedCustomerIndex()]);
      }
    }
  }

  selectCustomer(customer: ICustomer) {
    // The Walk-in Customer record of the database is the walk-in sale (customer 0)
    const picked = customer.customerId === 0 || this.isWalkInRecord(customer) ? this.walkInCustomer : customer;
    this.selectedCustomer.set(picked);
    this.customerSearchResults.set([]);
    this.customerSearchControl.setValue('', { emitEvent: false });
    // A delivery goes to the customer: their phone and address unless typed already
    const c = this.check();
    if (c && picked.customerId !== 0 && c.serviceType === 3) {
      this.check.set({ ...c, customerPhone: c.customerPhone || picked.phone || null, deliveryAddress: c.deliveryAddress || picked.customerAddress || null });
    }
    if (c) this.dirty.set(true);
  }

  // The customer a new check starts with: the terminal's default customer, else walk-in
  protected startCustomer(): ICustomer {
    const id = this.terminal()?.defaultCustomerId;
    return (id && this.availableCustomers().find(c => c.customerId === id)) || this.walkInCustomer;
  }

  // The cart is empty and still on walk-in: start with the terminal's customer
  private useStartCustomer(): void {
    const current = this.selectedCustomer();
    if (this.cartItems().length === 0 && (!current || current === this.walkInCustomer)) this.selectedCustomer.set(this.startCustomer());
  }

  selectWalkInCustomer() {
    this.selectCustomer(this.walkInCustomer);
  }

  // The record walk-in sales are booked on (SP_PosWalkInCustomerId names it "Walk-in Customer")
  private isWalkInRecord(c: ICustomer): boolean {
    return (c.customerName ?? '').trim().toLowerCase() === this.walkInCustomer.customerName.toLowerCase();
  }

  // Back to the barcode box, ready for the next scan
  // Ready for the scanner; in touch mode without opening the pad (a tap on the box opens it)
  protected focusBarcode(): void {
    setTimeout(() => this.touch.focusQuietly(document.getElementById('txtBarcode') as HTMLInputElement | null));
  }

  // ---- Charge lines: the service charge (a percent of the dishes), the delivery fee, the tip ----
  // Sold as lines of the products chosen in Restaurant > Set-up (not stocked), priced here and saved as such.

  // The dishes after their discounts and offers
  readonly dishesNet = computed(() => round3(this.cartItems().reduce((sum, i) => sum + this.lineNet(i), 0)));

  readonly chargeLines = computed<RestaurantCartItem[]>(() => {
    const s = this.settings();
    const c = this.check();
    if (!s || !c || this.cartItems().length === 0) return [];
    const lines: RestaurantCartItem[] = [];
    if (s.serviceChargePercent > 0 && s.serviceChargeProductId && (c.serviceType === 1 || !s.serviceChargeDineInOnly)) {
      const amount = round3(this.dishesNet() * s.serviceChargePercent / 100);
      if (amount > 0) lines.push(this.chargeLine('service', s.serviceChargeProductId, amount,
        this.transloco.translate('restaurant.serviceCharge', { percent: s.serviceChargePercent })));
    }
    if (c.serviceType === 3 && s.deliveryFee > 0 && s.deliveryFeeProductId) {
      lines.push(this.chargeLine('delivery', s.deliveryFeeProductId, round3(s.deliveryFee), this.transloco.translate('restaurant.deliveryFee')));
    }
    const tip = this.tip();
    if (tip && tip > 0 && s.tipProductId) {
      lines.push(this.chargeLine('tip', s.tipProductId, round3(tip), this.transloco.translate('restaurant.tip')));
    }
    return lines;
  });

  private chargeLine(kind: 'service' | 'delivery' | 'tip', productId: number, amount: number, name: string): RestaurantCartItem {
    // The catalog also sends each unit's tax rate (api/products/pos-catalog, TaxRate)
    const unit = this.baseUnitByProduct().get(productId) as (PosCatalogItem & { taxRate?: number | null }) | undefined;
    return {
      lineId: kind, id: productId, barcode: unit?.unitBarcode ?? '', name,
      price: amount, basePrice: amount, regularPrice: amount, priceSource: null, taxRate: unit?.taxRate ?? 0,
      qty: 1, stock: 1, factor: 1, isWeighed: false,
      modifiers: [], note: null, sentQty: 1, station: null, sendToKitchen: false, stockMode: 2, kind
    };
  }

  // Every line that is charged: the dishes, then the charges
  readonly allItems = computed(() => [...this.cartItems(), ...this.chargeLines()]);

  // Derived state (Automatic calculation)
  subtotal = computed(() => round3(this.allItems().reduce((acc, item) => acc + (item.price * item.qty), 0)));

  // ---- Discounts: per line and on the whole order, each a percent ("10%") or an amount ("5") ----
  orderDiscountPercent = signal<number | null>(null);
  orderDiscountAmount = signal<number | null>(null);

  // The cashier's limit from their role, in percent of the price; null = no limit (the API checks it again)
  // (a loyalty member's tier discount is always allowed)
  readonly maxDiscount = computed<number | null>(() => {
    const user = this.userState.currentUser();
    if (!user || user.isAdmin) return null;
    const max = user.maxDiscountPercent ?? null;
    const m = this.member();
    return max !== null && m?.canUse && m.discountPercent > max ? m.discountPercent : max;
  });

  private overLimit(discount: number, gross: number): boolean {
    const max = this.maxDiscount();
    if (max === null || discount <= 0) return false;
    return gross <= 0 || discount * 100 / gross > max + 0.005;
  }

  private alertLimit(): void {
    this.notice.say(this.transloco.translate('pos.messages.discountOverLimit', { max: this.maxDiscount() }), 'warning');
  }

  // true when a line, or the order as a whole, is over the cashier's limit
  private discountLimitProblem(): boolean {
    return this.allItems().some(i => this.overLimit(this.lineDiscount(i), this.lineGross(i)))
      || this.overLimit(this.lineDiscounts() + this.orderDiscount(), this.subtotal());
  }

  lineGross(item: RestaurantCartItem): number {
    return round3(item.price * item.qty);
  }

  // A special price is final: no discount on the line, and the order discount does not come off it
  isSpecial(item: RestaurantCartItem): boolean {
    return item.priceSource === 'S';
  }

  // The price at the till's location, as the cart keeps it
  protected priceOf(p: { unitSell: number; regularPrice?: number | null; priceSource?: 'S' | 'L' | 'R' | null; specialTo?: string | null; taxRate?: number | null }):
    Pick<RestaurantCartItem, 'price' | 'regularPrice' | 'priceSource' | 'specialTo' | 'taxRate'> {
    return { price: p.unitSell, regularPrice: p.regularPrice ?? p.unitSell, priceSource: p.priceSource ?? null, specialTo: p.specialTo ?? null,
             taxRate: p.taxRate ?? 0 };
  }

  // The price before is shown (crossed out) when the line sells below it
  priceBefore(item: RestaurantCartItem): number | null {
    return item.regularPrice != null && item.regularPrice > item.price ? item.regularPrice : null;
  }

  lineDiscount(item: RestaurantCartItem): number {
    if (this.isSpecial(item) || item.kind) return 0;
    const gross = this.lineGross(item);
    if (item.discountPercent) return round3(gross * item.discountPercent / 100);
    if (item.discountAmount) return Math.min(round3(item.discountAmount), gross);
    return 0;
  }

  // After the cashier's discount and the offer
  lineNet(item: RestaurantCartItem): number {
    return round3(this.lineGross(item) - this.lineDiscount(item) - this.offerDiscount(item));
  }

  readonly lineDiscounts = computed(() => round3(this.allItems().reduce((sum, i) => sum + this.lineDiscount(i), 0)));
  readonly linesNet = computed(() => round3(this.subtotal() - this.lineDiscounts() - this.offerDiscounts()));
  // What the order discount can come off: the lines not at a special price
  readonly discountableNet = computed(() => round3(this.allItems().filter(i => !this.isSpecial(i)).reduce((sum, i) => sum + this.lineNet(i), 0)));
  readonly hasSpecials = computed(() => this.allItems().some(i => this.isSpecial(i)));

  readonly orderDiscount = computed(() => {
    const net = this.discountableNet();
    const percent = this.orderDiscountPercent();
    if (percent) return round3(net * percent / 100);
    const amount = this.orderDiscountAmount();
    return amount ? Math.min(round3(amount), net) : 0;
  });

  // The tax of the check, as the server works it out (shared/utils/tax.ts); the order discount does not come
  // off special prices. Inside the prices, or added to the total when the prices do not include it.
  readonly tax = computed(() => {
    const s = this.taxSettings();
    const items = this.allItems();
    const taxes = lineTaxes(items.map(i => ({ net: this.lineNet(i), rate: i.taxRate ?? 0, shareable: !this.isSpecial(i) })),
      this.orderDiscount(), s.pricesInclude, s.enabled);
    return round3(taxes.reduce((sum, t) => sum + t, 0));
  });

  total = computed(() => round3(this.linesNet() - this.orderDiscount() + (this.taxAdded() ? this.tax() : 0)));

  discountText(percent: number | null | undefined, amount: number | null | undefined): string {
    if (percent) return percent + '%';
    if (amount) return String(amount);
    return '';
  }

  // "10%" = percent, "5" = amount, "" = no discount; null when the text is not valid
  private parseDiscount(text: string, maxAmount: number): { percent: number | null; amount: number | null } | null {
    const value = (text ?? '').trim().replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (!value) return { percent: null, amount: null };
    const isPercent = value.endsWith('%');
    const num = Number(value.replace('%', '').trim());
    if (!isFinite(num) || num < 0) return null;
    if (num === 0) return { percent: null, amount: null };
    if (isPercent) return num <= 100 ? { percent: num, amount: null } : null;
    return num <= maxAmount ? { percent: null, amount: round3(num) } : null;
  }

  setLineDiscount(line: RestaurantCartItem, text: string): void {
    let parsed = this.parseDiscount(text, this.lineGross(line));
    const key = this.lineKey(line);
    if (this.isSpecial(line)) {
      if ((text ?? '').trim()) this.notice.say(this.transloco.translate('pos.messages.specialNoDiscount', { name: line.name }), 'warning');
      parsed = { percent: null, amount: null };
    } else if (!parsed) {
      this.notice.say(this.transloco.translate('pos.messages.invalidDiscount', { max: this.lineGross(line).toFixed(3) }), 'warning');
    } else if (this.overLimit(this.lineDiscount({ ...line, discountPercent: parsed.percent, discountAmount: parsed.amount }), this.lineGross(line))) {
      this.alertLimit();
      parsed = null;
    }
    // Always write back, so the box shows the value in use (the old one when the text was invalid)
    this.cartItems.update(items => items.map(item => this.lineKey(item) === key
      ? { ...item, discountPercent: parsed ? parsed.percent : item.discountPercent, discountAmount: parsed ? parsed.amount : item.discountAmount }
      : item));
    this.dirty.set(true);
  }

  setOrderDiscount(input: HTMLInputElement): void {
    // Only off the lines that are not at a special price
    const base = this.discountableNet();
    const parsed = this.parseDiscount(input.value, base);
    if (!parsed) {
      this.notice.say(this.transloco.translate(this.hasSpecials() ? 'pos.messages.invalidDiscountSpecial' : 'pos.messages.invalidDiscount', { max: base.toFixed(3) }), 'warning');
    } else if (this.overLimit(this.lineDiscounts() + (parsed.percent ? round3(base * parsed.percent / 100) : parsed.amount ?? 0), this.subtotal())) {
      this.alertLimit();
    } else {
      this.orderDiscountPercent.set(parsed.percent);
      this.orderDiscountAmount.set(parsed.amount);
      this.dirty.set(true);
    }
    input.value = this.discountText(this.orderDiscountPercent(), this.orderDiscountAmount());
  }

  // A line of a check is one dish with its options and note: the same dish with other options is another line
  lineKey(item: RestaurantCartItem): string {
    return item.lineId;
  }

  // Lines that can take one more of the same: same unit, options and note
  private signature(item: Pick<RestaurantCartItem, 'id' | 'barcode' | 'modifiers' | 'note'>): string {
    return item.id + '|' + (item.barcode ?? '') + '|' + item.modifiers.map(m => m.modifierId).sort((a, b) => a - b).join(',')
      + '|' + (item.note ?? '').trim().toLowerCase();
  }

  private newLineId(): string {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  stockOf(productId: number): number {
    return this.stockByItem().get(productId) ?? 0;
  }

  protected factorOf(factor: number | null | undefined): number {
    return factor && factor > 0 ? factor : 1;
  }

  // Pieces of the product already in the check, over all its units
  private inCartPieces(productId: number): number {
    return this.cartItems()
      .filter(i => i.id === productId)
      .reduce((sum, i) => sum + i.qty * this.factorOf(i.factor), 0);
  }

  // How many more of this unit can still be added: what is on hand minus what is in the check. A dish made to order
  // or a product that is not stocked has no stock of its own (the API checks the ingredients when it is paid).
  availableToAdd(productId: number, factor?: number | null): number {
    if (this.stockModeOf(productId) !== 0) return Number.POSITIVE_INFINITY;
    const pieces = this.stockOf(productId) - this.inCartPieces(productId);
    return Math.max(0, Math.floor(pieces / this.factorOf(factor)));
  }

  // On hand at the location, counted in the unit of the line
  onHandInUnit(item: RestaurantCartItem): number {
    return Math.floor(this.stockOf(item.id) / this.factorOf(item.factor));
  }

  canAddOne(productId: number, factor?: number | null): boolean {
    return !this.stockLoaded() || this.availableToAdd(productId, factor) >= 1;
  }

  // Tells the cashier why the item was not added; true when it can be added
  protected checkStock(productId: number, name: string, factor?: number | null): boolean {
    if (this.canAddOne(productId, factor)) return true;
    const onHand = Math.floor(this.stockOf(productId) / this.factorOf(factor));
    this.notice.say(this.transloco.translate('pos.messages.outOfStock', { name, onHand }), 'warning');
    return false;
  }

  // ---- Products sold by weight (kg) ----

  // Enough on hand for this weight (on top of what is in the check already)
  protected checkWeightStock(productId: number, name: string, kg: number, factor?: number | null): boolean {
    if (!this.stockLoaded() || this.stockModeOf(productId) !== 0) return true;
    const left = this.stockOf(productId) - this.inCartPieces(productId);
    if (left + 0.0005 >= kg * this.factorOf(factor)) return true;
    this.notice.say(this.transloco.translate('pos.messages.outOfStockWeight', { name, onHand: Math.max(0, left).toFixed(3) }), 'warning');
    return false;
  }

  // The cashier types the weight on the pad; null when cancelled or not a weight
  protected async askWeight(name: string, current?: number): Promise<number | null> {
    const text = await this.touch.ask('number', this.transloco.translate('pos.messages.enterWeight', { name }), current ? current.toFixed(3) : '');
    if (text === null) return null;
    const kg = Number(text.replace(',', '.').trim());
    if (!isFinite(kg) || kg <= 0 || kg > 9999) {
      this.notice.say(this.transloco.translate('pos.messages.invalidWeight'), 'warning');
      return null;
    }
    return round3(kg);
  }

  // Corrects the weight of a weighed line (typed in)
  async changeWeight(line: RestaurantCartItem): Promise<void> {
    if (line.sentQty > 0) { this.notice.say(this.transloco.translate('restaurant.messages.sentNoChange'), 'warning'); return; }
    const kg = await this.askWeight(line.name, line.qty);
    if (!kg) return;
    const key = this.lineKey(line);
    const others = this.cartItems().filter(i => i.id === line.id && this.lineKey(i) !== key)
      .reduce((sum, i) => sum + i.qty * this.factorOf(i.factor), 0);
    if (this.stockLoaded() && this.stockModeOf(line.id) === 0 && this.stockOf(line.id) - others + 0.0005 < kg * this.factorOf(line.factor)) {
      this.notice.say(this.transloco.translate('pos.messages.outOfStockWeight',
        { name: line.name, onHand: Math.max(0, this.stockOf(line.id) - others).toFixed(3) }), 'warning');
      return;
    }
    this.cartItems.update(items => items.map(i => this.lineKey(i) === key ? { ...i, qty: kg } : i));
    this.dirty.set(true);
  }

  loadStock(): void {
    const locationId = this.locationId();
    this.stockLoaded.set(false);
    if (!locationId) {
      this.stockByItem.set(new Map());
      return;
    }
    this.stockService.getBalance(locationId).subscribe({
      next: (rows) => {
        // Ignore a late answer for a location that is no longer selected
        if (this.locationId() !== locationId) return;
        this.stockByItem.set(new Map(rows.map(r => [r.itemId, r.qtyOnHand])));
        this.stockLoaded.set(true);
      },
      error: (err) => console.error('Failed to load stock', err)
    });
  }

  // Dishes in the check (a weighed line counts once)
  totalItems = computed(() => this.cartItems().reduce((acc, item) => acc + (item.isWeighed ? 1 : item.qty), 0));

  // ---- Adding dishes ----

  // A dish as a new line: options asked first when the product has option groups
  protected addProduct(base: Omit<RestaurantCartItem, 'lineId' | 'basePrice' | 'baseRegularPrice' | 'modifiers' | 'note' | 'sentQty' | 'station' | 'sendToKitchen' | 'stockMode'>): void {
    if (!this.check()) return;
    const menu = this.menuItem(base.id);
    const line: RestaurantCartItem = {
      ...base,
      lineId: this.newLineId(),
      basePrice: base.price,
      baseRegularPrice: base.regularPrice ?? base.price,
      modifiers: [],
      note: null,
      sentQty: 0,
      station: menu?.kitchenStation ?? null,
      sendToKitchen: menu ? menu.sendToKitchen : true,
      stockMode: menu?.stockMode ?? 0,
    };
    if (line.isWeighed) {
      this.askWeight(line.name).then(kg => {
        if (kg && this.checkWeightStock(line.id, line.name, kg, line.factor)) this.pushLine({ ...line, qty: kg });
      });
      return;
    }
    if (!this.checkStock(line.id, line.name, line.factor)) return;
    const groups = this.modifierGroupsOf(line.id);
    if (groups.length > 0) {
      this.modifierDialog.set({ line, groups, picked: {}, note: '', editLineId: null });
      return;
    }
    this.pushLine(line);
  }

  // One more of a line with the same dish, options and note (not weighed), else a new line
  private pushLine(line: RestaurantCartItem): void {
    const sig = this.signature(line);
    this.cartItems.update(items => {
      const same = !line.isWeighed ? items.find(i => !i.isWeighed && this.signature(i) === sig) : undefined;
      return same
        ? items.map(i => i === same ? { ...i, qty: i.qty + line.qty } : i)
        : [...items, line];
    });
    this.dirty.set(true);
  }

  // Scanning a barcode (packed drinks, desserts ...): the same as touching its tile
  search() {
    const value = this.barcodeControl.value.trim();
    if (!value || !this.check()) return;

    this.productService.productGetByBarcode({ barcode: value, locationId: this.locationId() }).subscribe({
      next: (product) => {
        // The API answers an unknown barcode with an empty product: it may be a loyalty member card
        if (!product || !product.productId) {
          this.findMemberCard(value).then(found => {
            if (!found) this.notice.say(this.transloco.translate('pos.messages.invalidBarcode'), 'warning');
          });
        } else {
          this.addProduct({
            id: product.productId,
            barcode: product.unitBarcode,
            name: product.productName,
            ...this.priceOf(product),
            stock: 1,
            factor: this.factorOf(product.unitFactor),
            qty: 1,
            isWeighed: !!product.isWeighed
          });
        }
        this.barcodeControl.reset();
        this.focusBarcode();
      },
      error: (err) => {
        if (err.status === 404) this.notice.say(this.transloco.translate('pos.messages.invalidBarcode'), 'warning');
        else console.error('Unexpected error:', err);
        this.barcodeControl.reset();
        this.focusBarcode();
      }
    });
  }

  // ---- Options and notes ----
  readonly modifierDialog = signal<ModifierDialog | null>(null);

  groupName(g: RestaurantModifierGroup): string {
    return (this.language.current() === 'ar' ? (g.nameAr || g.nameEn) : (g.nameEn || g.nameAr)) ?? '';
  }

  modifierName(m: { nameEn: string | null; nameAr: string | null }): string {
    return (this.language.current() === 'ar' ? (m.nameAr || m.nameEn) : (m.nameEn || m.nameAr)) ?? '';
  }

  isPicked(d: ModifierDialog, groupId: number, modifierId: number): boolean {
    return (d.picked[groupId] ?? []).includes(modifierId);
  }

  // A group of one choice switches between its options; a group of several adds and removes up to its limit
  toggleModifier(groupId: number, modifierId: number): void {
    const d = this.modifierDialog();
    if (!d) return;
    const g = d.groups.find(x => x.groupId === groupId);
    if (!g) return;
    const current = d.picked[groupId] ?? [];
    let next: number[];
    if (current.includes(modifierId)) next = current.filter(id => id !== modifierId);
    else if (g.maxSelect === 1) next = [modifierId];
    else if (g.maxSelect > 0 && current.length >= g.maxSelect) {
      this.notice.say(this.transloco.translate('restaurant.messages.maxChoices', { group: this.groupName(g), max: g.maxSelect }), 'warning');
      return;
    } else next = [...current, modifierId];
    this.modifierDialog.set({ ...d, picked: { ...d.picked, [groupId]: next } });
  }

  setDialogNote(note: string): void {
    const d = this.modifierDialog();
    if (d) this.modifierDialog.set({ ...d, note });
  }

  // The unit price with the options picked so far
  dialogPrice(d: ModifierDialog): number {
    return round3(d.line.basePrice + this.pickedModifiers(d).reduce((sum, m) => sum + m.price, 0));
  }

  private pickedModifiers(d: ModifierDialog): ChosenModifier[] {
    const chosen: ChosenModifier[] = [];
    for (const g of d.groups) {
      for (const m of g.modifiers) {
        if ((d.picked[g.groupId] ?? []).includes(m.modifierId)) {
          chosen.push({ modifierId: m.modifierId, groupId: g.groupId, name: this.modifierName(m), price: m.price });
        }
      }
    }
    return chosen;
  }

  confirmModifiers(): void {
    const d = this.modifierDialog();
    if (!d) return;
    const missing = d.groups.find(g => g.minSelect > 0 && (d.picked[g.groupId] ?? []).length < g.minSelect);
    if (missing) {
      this.notice.say(this.transloco.translate('restaurant.messages.minChoices', { group: this.groupName(missing), min: missing.minSelect }), 'warning');
      return;
    }
    const modifiers = this.pickedModifiers(d);
    const extra = round3(modifiers.reduce((sum, m) => sum + m.price, 0));
    const note = d.note.trim().slice(0, 200) || null;
    const priced: RestaurantCartItem = {
      ...d.line, modifiers, note,
      price: round3(d.line.basePrice + extra),
      regularPrice: round3((d.line.baseRegularPrice ?? d.line.basePrice) + extra)
    };
    this.modifierDialog.set(null);
    if (d.editLineId) {
      this.cartItems.update(items => items.map(i => i.lineId === d.editLineId ? { ...priced, lineId: i.lineId, qty: i.qty } : i));
      this.dirty.set(true);
    } else {
      this.pushLine(priced);
    }
  }

  cancelModifiers(): void {
    this.modifierDialog.set(null);
  }

  // Options and note of a line not sent yet (once the kitchen has it, it can only be voided and added again)
  editLine(line: RestaurantCartItem): void {
    if (line.kind) return;
    if (line.sentQty > 0) {
      this.notice.say(this.transloco.translate('restaurant.messages.sentNoChange'), 'warning');
      return;
    }
    const picked: Record<number, number[]> = {};
    for (const m of line.modifiers) picked[m.groupId] = [...(picked[m.groupId] ?? []), m.modifierId];
    this.modifierDialog.set({ line, groups: this.modifierGroupsOf(line.id), picked, note: line.note ?? '', editLineId: line.lineId });
  }

  // "Medium, + Cheese - no onions": the options and the note of a line (kitchen ticket, receipt)
  lineNoteText(item: RestaurantCartItem): string | null {
    const parts = item.modifiers.map(m => m.name).filter(n => !!n);
    const text = [parts.join(', '), (item.note ?? '').trim()].filter(t => !!t).join(' - ');
    return text || null;
  }

  // ---- Quantities ----

  updateQuantity(line: RestaurantCartItem, change: number) {
    if (change < 0 && line.qty + change < 1) return;
    if (change < 0 && line.qty + change < line.sentQty) {
      this.confirmVoid(line, line.qty + change);
      return;
    }
    if (change > 0 && !this.checkStock(line.id, line.name, line.factor)) return;
    const key = this.lineKey(line);
    this.cartItems.update(items => items.map(item => this.lineKey(item) === key ? { ...item, qty: item.qty + change } : item));
    this.dirty.set(true);
  }

  // The quantity of a line typed on the pad (touch the number): not below 1, not more than the location has
  async editQuantity(line: RestaurantCartItem): Promise<void> {
    if (line.isWeighed) { this.changeWeight(line); return; }
    const text = await this.touch.ask('number', this.transloco.translate('pos.touch.quantityOf', { name: line.name }), '');
    if (text === null || text.trim() === '') return;
    const qty = Math.floor(Number(text));
    if (!isFinite(qty) || qty < 1 || qty > 99999) {
      this.notice.say(this.transloco.translate('pos.touch.invalidQuantity'), 'warning');
      return;
    }
    const key = this.lineKey(line);
    const current = this.cartItems().find(i => this.lineKey(i) === key);
    if (!current) return;
    if (qty < current.sentQty) { this.confirmVoid(current, qty); return; }
    if (qty > current.qty && this.stockLoaded() && this.availableToAdd(current.id, current.factor) < qty - current.qty) {
      const onHand = Math.floor(this.stockOf(current.id) / this.factorOf(current.factor));
      this.notice.say(this.transloco.translate('pos.messages.outOfStock', { name: current.name, onHand }), 'warning');
      return;
    }
    this.cartItems.update(items => items.map(i => this.lineKey(i) === key ? { ...i, qty } : i));
    this.dirty.set(true);
  }

  // Fewer than the kitchen already has: the difference is voided (sent as a VOID with the next save)
  private async confirmVoid(line: RestaurantCartItem, qty: number): Promise<void> {
    const voided = round3(line.sentQty - qty);
    if (!(await this.notice.ask(this.transloco.translate('restaurant.messages.confirmVoidLine', { qty: voided, name: line.name }), { danger: true }))) return;
    const key = this.lineKey(line);
    this.cartItems.update(items => items.map(i => this.lineKey(i) === key ? { ...i, qty } : i));
    this.dirty.set(true);
  }

  async removeItem(line: RestaurantCartItem) {
    const sent = line.sentQty > 0;
    const question = sent
      ? this.transloco.translate('restaurant.messages.confirmVoidLine', { qty: line.sentQty, name: line.name })
      : this.transloco.translate('pos.messages.confirmRemoveItem');
    if (!(await this.notice.ask(question, { danger: true }))) return;
    const key = this.lineKey(line);
    if (sent && line.sendToKitchen) {
      this.voidedSent.update(list => [...list, { productId: line.id, itemName: line.name, quantity: -line.sentQty, note: this.lineNoteText(line), station: line.station }]);
    }
    this.cartItems.update(items => items.filter(item => this.lineKey(item) !== key));
    this.dirty.set(true);
  }

  // ---- What goes to the kitchen with the next save: the new quantities and the VOIDs ----
  readonly pendingFire = computed<KitchenFireLine[]>(() => {
    const lines: KitchenFireLine[] = [...this.voidedSent()];
    for (const i of this.cartItems()) {
      if (!i.sendToKitchen) continue;
      const delta = round3(i.qty - i.sentQty);
      if (delta !== 0) lines.push({ productId: i.id, itemName: i.name, quantity: delta, note: this.lineNoteText(i), station: i.station });
    }
    return lines;
  });

  unsent(item: RestaurantCartItem): number {
    return item.sendToKitchen ? round3(item.qty - item.sentQty) : 0;
  }

  // ---- Location ----

  onLocationChange(value: string | number | null): void {
    const id = Number(value) || null;
    if (this.check() && this.dirty()) {
      this.notice.say(this.transloco.translate('restaurant.messages.saveFirst'), 'warning');
      return;
    }
    this.closeCheck();
    this.locationId.set(id);
    this.terminalService.check(id);
    this.locationChanged();
    try {
      if (id) localStorage.setItem(this.locationStorageKey(), String(id));
    } catch { /* storage unavailable: just not remembered */ }
  }

  // The stock, offers, prices (tiles) and the floor of the till's location
  protected locationChanged(): void {
    this.loadStock();
    this.loadOffers();
    this.loadCatalog();
    this.loadFloor();
    this.repriceCart();
  }

  // The lines at the current location's prices (special, location or the unit's own) plus their options; a line that
  // comes to a special price loses its discount (a special price is final)
  protected repriceCart(): void {
    const locationId = this.locationId();
    const barcodes = [...new Set(this.cartItems().map(i => i.barcode).filter(b => !!b))];
    if (!locationId || barcodes.length === 0) return;
    forkJoin(barcodes.map(barcode => this.productService.productGetByBarcode({ barcode, locationId }).pipe(catchError(() => of(null)))))
      .subscribe(products => {
        if (this.locationId() !== locationId) return;
        const byBarcode = new Map(products.filter(p => !!p?.productId).map(p => [p!.unitBarcode, p!]));
        let changed = false;
        this.cartItems.update(items => items.map(item => {
          const p = byBarcode.get(item.barcode);
          if (!p) return item;
          const price = this.priceOf(p);
          const extra = round3(item.modifiers.reduce((sum, m) => sum + m.price, 0));
          if (price.price === item.basePrice && price.priceSource === item.priceSource) return item;
          changed = true;
          const next: RestaurantCartItem = {
            ...item, ...price, basePrice: price.price, baseRegularPrice: price.regularPrice,
            price: round3(price.price + extra), regularPrice: round3((price.regularPrice ?? price.price) + extra)
          };
          return price.priceSource === 'S' ? { ...next, discountPercent: null, discountAmount: null } : next;
        }));
        if (changed) {
          this.dirty.set(true);
          this.notice.say(this.transloco.translate('pos.messages.repriced'), 'info');
        }
      });
  }

  private locationStorageKey(): string {
    return 'restaurantpos.location.' + (this.userState.currentUser()?.userId ?? '');
  }

  private rememberedLocationId(): number | null {
    try {
      return Number(localStorage.getItem(this.locationStorageKey())) || null;
    } catch {
      return null;
    }
  }

  // The customer account of the sale's customer (app-pos-customer-account)
  readonly showCustomerAccount = signal(false);

  // ---- Loyalty (api/loyalty): the customer's membership, the tier's discount, paying with points ----
  private readonly loyaltyService = inject(LoyaltyService);
  readonly member = signal<LoyaltyPosMember | null>(null);
  private memberDiscount: number | null = null;      // the order discount put in for the member's tier

  // The points method is not one of the buttons: the member panel pays with points
  readonly loyaltyMethod = computed(() => this.paymentMethods().find(m => m.isLoyalty) ?? null);
  readonly posMethods = computed(() => this.paymentMethods().filter(m => !m.isLoyalty));
  readonly pointsUsed = computed(() => {
    const id = this.loyaltyMethod()?.paymentMethodId;
    const value = this.member()?.pointValue ?? 0;
    if (!id || !(value > 0)) return 0;
    return Math.round(this.payments().filter(p => p.methodId === id).reduce((s, p) => s + p.amount, 0) / value);
  });
  // The points that pay what is left (whole points, not more than the balance)
  readonly pointsForRest = computed(() => {
    const m = this.member();
    if (!m || !(m.pointValue > 0)) return 0;
    const left = Math.max(0, m.pointsBalance - this.pointsUsed());
    return Math.max(0, Math.min(left, Math.floor(this.remaining() / m.pointValue + 1e-9)));
  });
  readonly canPayWithPoints = computed(() => !!this.loyaltyMethod() && !!this.member()?.canUse && this.remaining() > 0);

  private loadMember(customerId: number): void {
    if (!customerId) { this.applyMember(null); return; }
    this.loyaltyService.find(null, customerId).subscribe({
      next: (m) => { if (this.selectedCustomer()?.customerId === customerId) this.applyMember(m); },
      error: () => this.applyMember(null)   // 404: not a member
    });
  }

  private applyMember(m: LoyaltyPosMember | null): void {
    this.member.set(m);
    // The tier's discount: on the check when it has none; off again with the member
    if (this.memberDiscount !== null && this.orderDiscountPercent() === this.memberDiscount && !this.orderDiscountAmount())
      this.orderDiscountPercent.set(null);
    this.memberDiscount = null;
    if (m?.canUse && m.discountPercent > 0 && !this.orderDiscountPercent() && !this.orderDiscountAmount()) {
      this.orderDiscountPercent.set(m.discountPercent);
      this.memberDiscount = m.discountPercent;
    }
    // Points paid with by another member go
    const id = this.loyaltyMethod()?.paymentMethodId;
    if (id && !m?.canUse) this.payments.update(list => list.filter(p => p.methodId !== id));
  }

  payWithPoints(): void {
    const m = this.member();
    const method = this.loyaltyMethod();
    if (!m?.canUse || !method) return;
    const points = this.pointsForRest();
    if (points <= 0 || points < m.minRedeem) {
      this.notice.say(this.transloco.translate('pos.loyalty.minRedeem', { min: m.minRedeem }), 'warning');
      return;
    }
    this.payments.update(list => [...list, { methodId: method.paymentMethodId, amount: round3(points * m.pointValue) }]);
    this.change.set(0);
  }

  // A loyalty card (or a member's phone): its customer becomes the check's
  private async findMemberCard(code: string): Promise<boolean> {
    const m = await firstValueFrom(this.loyaltyService.find(code)).catch(() => null);
    if (!m) return false;
    const c = this.availableCustomers().find(x => x.customerId === m.customerId)
      ?? { customerId: m.customerId, customerName: m.customerName ?? '', phone: m.phone ?? '', email: m.email ?? '',
           customerAddress: m.address ?? '', customerStatusId: 1, notes: '' };
    this.selectCustomer(c);
    this.notice.say(this.transloco.translate('pos.loyalty.memberFound', { name: m.customerName ?? '', points: m.pointsBalance }), 'success');
    return true;
  }

  // ---- Payment methods ----

  methodName(method: PaymentMethod | undefined): string {
    if (!method) return '';
    return this.language.current() === 'ar' ? (method.paymentMethodNameAr || method.paymentMethodNameEn) : method.paymentMethodNameEn;
  }

  methodById(id: number): PaymentMethod | undefined {
    return this.paymentMethods().find(m => m.paymentMethodId === id);
  }

  // Only cash can be handed over in excess (the difference is given back as change)
  isCash(id: number | null): boolean {
    return (this.methodById(id ?? 0)?.paymentMethodNameEn ?? '').toLowerCase() === 'cash';
  }

  // ---- Quick cash (touch): the exact amount and the next round notes ----
  readonly cashMethodId = computed(() => this.paymentMethods().find(m => this.isCash(m.paymentMethodId))?.paymentMethodId ?? null);
  readonly quickCash = computed(() => {
    const due = this.remaining();
    if (!(due > 0)) return [] as number[];
    const notes = [1, 5, 10, 20, 50, 100].map(n => Math.ceil(due / n - 1e-9) * n);
    return [...new Set(notes)].filter(v => v > due + 1e-9).sort((a, b) => a - b).slice(0, 4);
  });

  // The customer hands over this much cash: paid at once (the rest is change)
  payCash(amount: number | null): void {
    const cash = this.cashMethodId();
    if (!cash) return;
    this.payMethodId.set(cash);
    this.tendered.set(amount);
    this.addPayment();
  }

  // Send (F7): new or changed lines to save and send to the kitchen
  canSend(): boolean {
    const c = this.check();
    return !!c && !this.isSaving() && !this.splitting() && (this.dirty() || c.checkId === 0) && this.cartItems().length > 0;
  }

  // Pay (F9): the payment dialog of the check on screen, with what is left as the amount
  openPayment(): void {
    if (this.mode() !== 'order' || this.cartItems().length === 0 || this.splitting()) return;
    if (!this.payMethodId()) this.payMethodId.set(this.cashMethodId() ?? this.posMethods()[0]?.paymentMethodId ?? null);
    this.tendered.set(null);
    this.payOpen.set(true);
  }

  // Keyboard on a check: F2 barcode, F3 menu search, F4 customer, F7 send to the kitchen, F9 pay (in the dialog:
  // pay and close), Esc closes the payment dialog
  @HostListener('window:keydown', ['$event'])
  onPosKey(event: KeyboardEvent): void {
    if (this.mode() !== 'order' || this.modifierDialog() || this.movingTable() || this.showCustomerAccount()) return;
    const focus = (id: string) => setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus());
    switch (event.key) {
      case 'F2': focus('txtBarcode'); break;
      case 'F3': focus('txtSearch'); break;
      case 'F4': focus('txtCustomer'); break;
      case 'F7': if (!this.payOpen() && this.canSend()) this.sendCheck(); break;
      case 'F9': if (!this.payOpen()) this.openPayment(); else if (this.isFullyPaid()) this.payCheck(); break;
      case 'Escape': if (!this.payOpen()) return; this.payOpen.set(false); this.focusBarcode(); break;
      default: return;
    }
    event.preventDefault();
  }

  // One touch: what is left paid in cash, and the check paid
  exactCashAndPay(): void {
    if (this.cartItems().length === 0 || this.isSaving()) return;
    if (this.remaining() > 0) this.payCash(null);
    if (this.isFullyPaid()) this.payCheck();
  }

  // The amount box stays empty (its hint shows what is left; empty = pay what is left): a typed amount is never
  // mixed into a filled-in one
  selectPayMethod(id: number): void {
    this.payMethodId.set(id);
    this.tendered.set(null);
  }

  // What the box shows: the text as typed ("1." stays "1."), empty once the amount is cleared (tendered null)
  readonly tenderedText = signal('');
  tenderedShown(): string {
    return this.tendered() === null ? '' : this.tenderedText();
  }

  // The amount typed (a text box, so the touch pad can type "1." on the way to "1.5"): empty = what is left;
  // anything that is not a plain amount (e.g. "2.0.5") = NaN, refused by addPayment instead of paying what is left
  setTendered(el: HTMLInputElement): void {
    const text = el.value.trim();
    this.tenderedText.set(el.value);
    this.tendered.set(text === '' ? null : /^\d*\.?\d*$/.test(text) && text !== '.' ? +text : NaN);
  }

  addPayment(): void {
    const methodId = this.payMethodId();
    const remaining = this.remaining();
    if (!methodId || this.cartItems().length === 0) return;
    if (remaining <= 0) {
      this.notice.say(this.transloco.translate('pos.messages.alreadyPaid'), 'warning');
      return;
    }
    // An empty amount means "pay what is left"
    const tendered = round3(this.tendered() ?? remaining);
    if (!(tendered > 0)) {
      this.notice.say(this.transloco.translate('pos.messages.invalidAmount'), 'warning');
      return;
    }
    if (tendered > remaining && !this.isCash(methodId)) {
      this.notice.say(this.transloco.translate('pos.messages.overpayCard'), 'warning');
      return;
    }
    const amount = Math.min(tendered, remaining);
    this.payments.update(list => [...list, { methodId, amount, received: tendered }]);
    this.change.set(this.changeOf(this.payments()));
    this.tendered.set(null);
  }

  // The cash given back: what was handed over above what each payment covers
  private changeOf(list: PaymentLine[]): number {
    return round3(list.reduce((sum, p) => sum + Math.max(0, (p.received ?? p.amount) - p.amount), 0));
  }

  removePayment(index: number): void {
    this.payments.update(list => list.filter((_, i) => i !== index));
    this.change.set(this.changeOf(this.payments()));
  }

  // The tip the customer leaves, as a line of the tip product (Restaurant > Set-up)
  async askTip(): Promise<void> {
    if (!this.settings()?.tipProductId) {
      this.notice.say(this.transloco.translate('restaurant.messages.noTipProduct'), 'warning');
      return;
    }
    const text = await this.touch.ask('number', this.transloco.translate('restaurant.tipPrompt'), this.tip() ? String(this.tip()) : '');
    if (text === null) return;
    const amount = text.trim() === '' ? 0 : Number(text.replace(',', '.'));
    if (!isFinite(amount) || amount < 0 || amount > 999999) {
      this.notice.say(this.transloco.translate('pos.messages.invalidAmount'), 'warning');
      return;
    }
    this.tip.set(amount > 0 ? round3(amount) : null);
    this.payments.set([]);
    this.change.set(0);
    this.dirty.set(true);
  }

  // ===================== The floor =====================

  loadFloor(): void {
    const locationId = this.locationId();
    if (!locationId) {
      this.tables.set([]);
      this.checks.set([]);
      this.floorLoaded.set(true);
      return;
    }
    forkJoin({
      tables: this.restaurant.getTables(locationId, true),
      checks: this.restaurant.getChecks(locationId)
    }).subscribe({
      next: ({ tables, checks }) => {
        if (this.locationId() !== locationId) return;
        this.tables.set(tables);
        this.checks.set(checks);
        this.floorLoaded.set(true);
      },
      error: (err) => {
        this.floorLoaded.set(true);
        if (err.status !== 403) console.error('Failed to load the floor', err);
      }
    });
  }

  // The tables by area ("" = no area), each with its open checks
  readonly areas = computed(() => {
    const byTable = new Map<number, RestaurantCheck[]>();
    for (const c of this.checks()) {
      if (c.tableId) byTable.set(c.tableId, [...(byTable.get(c.tableId) ?? []), c]);
    }
    const areas = new Map<string, { table: RestaurantTable; checks: RestaurantCheck[] }[]>();
    for (const t of this.tables()) {
      const key = t.areaName ?? '';
      areas.set(key, [...(areas.get(key) ?? []), { table: t, checks: byTable.get(t.tableId) ?? [] }]);
    }
    return [...areas.entries()].map(([name, tables]) => ({ name, tables }));
  });

  readonly takeawayChecks = computed(() => this.checks().filter(c => c.serviceType === 2));
  readonly deliveryChecks = computed(() => this.checks().filter(c => c.serviceType === 3));

  // Kitchen tickets of a table's checks: ready to serve, still being made
  readyOf(checks: RestaurantCheck[]): number {
    return checks.reduce((sum, c) => sum + c.kitchenReady, 0);
  }

  pendingOf(checks: RestaurantCheck[]): number {
    return checks.reduce((sum, c) => sum + c.kitchenPending, 0);
  }

  // Minutes since the check was opened
  minutesOpen(c: RestaurantCheck): number {
    return Math.max(0, Math.floor((Date.now() - new Date(c.openedAt).getTime()) / 60000));
  }

  // A free table: a new check on it (guests asked); a table with one check: that check; with more: pick one
  async openTable(table: RestaurantTable, checks: RestaurantCheck[]): Promise<void> {
    if (checks.length === 1) { this.openCheck(checks[0].checkId); return; }
    if (checks.length > 1) { this.pickChecks.set({ table, checks }); return; }
    const text = await this.touch.ask('number', this.transloco.translate('restaurant.guestsPrompt', { table: table.tableName }), String(table.seats));
    if (text === null) return;
    const guests = Math.floor(Number(text) || 0);
    this.startCheck({ serviceType: 1, tableId: table.tableId, tableName: table.tableName, guests: guests > 0 ? guests : null });
  }

  // A table with several checks (split bills): which one, or another new one
  readonly pickChecks = signal<{ table: RestaurantTable; checks: RestaurantCheck[] } | null>(null);

  newCheckOnTable(table: RestaurantTable): void {
    this.pickChecks.set(null);
    this.startCheck({ serviceType: 1, tableId: table.tableId, tableName: table.tableName, guests: null });
  }

  newTakeaway(): void {
    this.startCheck({ serviceType: 2, tableId: null, tableName: null, guests: null });
  }

  newDelivery(): void {
    this.startCheck({ serviceType: 3, tableId: null, tableName: null, guests: null });
  }

  private startCheck(start: { serviceType: ServiceType; tableId: number | null; tableName: string | null; guests: number | null }): void {
    if (!this.locationId()) {
      this.notice.say(this.transloco.translate(this.locations().length ? 'pos.messages.selectLocation' : 'pos.messages.noLocation'), 'warning');
      return;
    }
    this.resetCart();
    this.check.set({ checkId: 0, version: 0, ...start, label: null, customerPhone: null, deliveryAddress: null });
    this.dirty.set(false);
    this.mode.set('order');
    this.focusBarcode();
  }

  openCheck(checkId: number): void {
    this.pickChecks.set(null);
    this.restaurant.getCheck(checkId).subscribe({
      next: (c) => {
        let cart: RestaurantCart | null = null;
        try {
          cart = JSON.parse(c.cart ?? '');
        } catch {
          cart = null;
        }
        this.resetCart();
        this.check.set({
          checkId: c.checkId, version: c.version, serviceType: c.serviceType, tableId: c.tableId, tableName: c.tableName,
          guests: c.guests, label: c.label, customerPhone: c.customerPhone, deliveryAddress: c.deliveryAddress ?? null
        });
        if (!cart) {
          this.notice.say(this.transloco.translate('pos.messages.heldUnreadable'), 'warning');
        } else {
          this.cartItems.set(cart.items ?? []);
          this.orderDiscountPercent.set(cart.orderDiscountPercent ?? null);
          this.orderDiscountAmount.set(cart.orderDiscountAmount ?? null);
          this.tip.set(cart.tip ?? null);
          const customer = cart.customer
            ? this.availableCustomers().find(x => x.customerId === cart!.customer!.customerId) ?? cart.customer
            : null;
          if (customer && customer.customerId !== 0) this.selectedCustomer.set(customer);
        }
        this.dirty.set(false);
        this.mode.set('order');
        this.repriceCart();   // a special price may have started or ended since it was saved
      },
      error: (err) => {
        this.loadFloor();
        this.showApiError(err);
      }
    });
  }

  // Back to the floor; unsaved changes are kept only when they are saved (sent)
  async backToFloor(): Promise<void> {
    const c = this.check();
    const hasChanges = this.dirty() && (this.cartItems().length > 0 || (c?.checkId ?? 0) > 0);
    if (hasChanges && !(await this.notice.ask(this.transloco.translate('restaurant.messages.discardChanges'), { danger: true }))) return;
    this.closeCheck();
  }

  protected closeCheck(): void {
    this.resetCart();
    this.check.set(null);
    this.dirty.set(false);
    this.mode.set('floor');
    this.loadFloor();
  }

  async editGuests(): Promise<void> {
    const c = this.check();
    if (!c) return;
    const text = await this.touch.ask('number', this.transloco.translate('restaurant.guests'), c.guests ? String(c.guests) : '');
    if (text === null) return;
    const guests = Math.floor(Number(text) || 0);
    this.check.set({ ...c, guests: guests > 0 ? guests : null });
    this.dirty.set(true);
  }

  async editLabel(): Promise<void> {
    const c = this.check();
    if (!c) return;
    const text = await this.touch.ask('text', this.transloco.translate('restaurant.labelPrompt'), c.label ?? '');
    if (text === null) return;
    this.check.set({ ...c, label: text.trim().slice(0, 100) || null });
    this.dirty.set(true);
  }

  setDeliveryField(field: 'customerPhone' | 'deliveryAddress', value: string): void {
    const c = this.check();
    if (!c) return;
    this.check.set({ ...c, [field]: value.trim() ? value : null });
    this.dirty.set(true);
  }

  // ---- Saving a check: the new lines go to the kitchen at the same time ----

  private cartJson(items: RestaurantCartItem[]): string {
    const cart: RestaurantCart = {
      items,
      customer: this.selectedCustomer(),
      orderDiscountPercent: this.orderDiscountPercent(),
      orderDiscountAmount: this.orderDiscountAmount(),
      tip: this.tip()
    };
    return JSON.stringify(cart);
  }

  // Saves the check and sends what the kitchen does not have yet; true when saved
  protected async saveCheck(): Promise<boolean> {
    const c = this.check();
    const locationId = this.locationId();
    if (!c || !locationId || this.isSaving()) return false;
    if (c.checkId === 0 && this.cartItems().length === 0) return false;
    if (c.serviceType === 3 && (!c.customerPhone || !c.deliveryAddress)) {
      this.notice.say(this.transloco.translate('restaurant.messages.deliveryDetails'), 'warning');
      return false;
    }
    const fire = this.pendingFire();
    const customer = this.selectedCustomer();
    const sentItems = this.cartItems().map(i => ({ ...i, sentQty: i.qty }));
    this.isSaving.set(true);
    try {
      const saved = await firstValueFrom(this.restaurant.saveCheck({
        checkId: c.checkId,
        version: c.version,
        locationId,
        tableId: c.tableId,
        serviceType: c.serviceType,
        guests: c.guests,
        label: c.label,
        customerId: customer && customer.customerId !== 0 ? customer.customerId : null,
        customerName: customer && customer.customerId !== 0 ? customer.customerName : null,
        customerPhone: c.customerPhone || (customer?.customerId ? customer.phone : null) || null,
        deliveryAddress: c.deliveryAddress,
        itemCount: this.totalItems(),
        totalAmount: this.total(),
        cart: this.cartJson(sentItems),
        fire
      }));
      this.check.set({ ...c, checkId: saved.checkId, version: saved.version });
      this.cartItems.set(sentItems);
      this.voidedSent.set([]);
      this.dirty.set(false);
      if (saved.tickets.length && this.settings()?.printKitchenTickets) this.printKitchenTickets(saved.tickets, fire, c);
      return true;
    } catch (err: any) {
      if (err.status === 403 && err.error?.code === 'terminal') this.terminalService.check(this.locationId());
      else this.showApiError(err);
      return false;
    } finally {
      this.isSaving.set(false);
    }
  }

  // Send: the check is saved with its new lines for the kitchen; back to the floor
  async sendCheck(): Promise<void> {
    if (await this.saveCheck()) {
      this.notice.say(this.transloco.translate('restaurant.messages.sent'), 'success');
      this.closeCheck();
    }
  }

  // Another table for the check (dine-in): saved at once
  readonly movingTable = signal(false);

  async moveToTable(table: RestaurantTable): Promise<void> {
    const c = this.check();
    this.movingTable.set(false);
    if (!c || table.tableId === c.tableId) return;
    this.check.set({ ...c, serviceType: 1, tableId: table.tableId, tableName: table.tableName });
    this.dirty.set(true);
    if (c.checkId > 0 && await this.saveCheck()) {
      this.notice.say(this.transloco.translate('restaurant.messages.moved', { table: table.tableName }), 'success');
    }
  }

  // ---- Separate bills: the lines picked go to a new check of the same table ----
  readonly splitting = signal(false);
  readonly splitPicked = signal<Set<string>>(new Set());

  async startSplit(): Promise<void> {
    const c = this.check();
    if (!c || this.cartItems().length < 2) {
      this.notice.say(this.transloco.translate('restaurant.messages.splitNeedsLines'), 'warning');
      return;
    }
    // Both checks are saved: the changes of this one are saved (sent) first
    if (this.dirty() || c.checkId === 0) {
      if (!(await this.saveCheck())) return;
    }
    this.splitPicked.set(new Set());
    this.splitting.set(true);
  }

  toggleSplitLine(line: RestaurantCartItem): void {
    const next = new Set(this.splitPicked());
    if (next.has(line.lineId)) next.delete(line.lineId); else next.add(line.lineId);
    this.splitPicked.set(next);
  }

  async confirmSplit(): Promise<void> {
    const c = this.check();
    const picked = this.splitPicked();
    const moved = this.cartItems().filter(i => picked.has(i.lineId));
    const kept = this.cartItems().filter(i => !picked.has(i.lineId));
    if (!c || moved.length === 0 || kept.length === 0) {
      this.notice.say(this.transloco.translate('restaurant.messages.splitPick'), 'warning');
      return;
    }
    const label = await this.touch.ask('text', this.transloco.translate('restaurant.labelPrompt'), '');
    if (label === null) return;
    const amount = (items: RestaurantCartItem[]) => round3(items.reduce((sum, i) => sum + this.lineGross(i) - this.lineDiscount(i), 0));
    const count = (items: RestaurantCartItem[]) => items.reduce((sum, i) => sum + (i.isWeighed ? 1 : i.qty), 0);
    const movedCart: RestaurantCart = { items: moved, customer: null };
    this.isSaving.set(true);
    this.restaurant.splitCheck(c.checkId, {
      version: c.version,
      cart: this.cartJson(kept), itemCount: count(kept), totalAmount: amount(kept),
      newCart: JSON.stringify(movedCart), newItemCount: count(moved), newTotalAmount: amount(moved),
      newLabel: label.trim().slice(0, 100) || null
    }).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        this.splitting.set(false);
        this.cartItems.set(kept);
        this.check.set({ ...c, version: r.version });
        this.dirty.set(false);
        this.notice.say(this.transloco.translate('restaurant.messages.splitDone', { id: r.newCheckId }), 'success');
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showApiError(err);
      }
    });
  }

  cancelSplit(): void {
    this.splitting.set(false);
    this.splitPicked.set(new Set());
  }

  // ---- Voiding a check (nothing is sold); what the kitchen had of it is sent as VOIDs ----
  async voidCheck(): Promise<void> {
    const c = this.check();
    if (!c) return;
    if (c.checkId === 0) {
      if (this.cartItems().length === 0 || await this.notice.ask(this.transloco.translate('restaurant.messages.discardChanges'), { danger: true })) {
        this.closeCheck();
      }
      return;
    }
    const reason = await this.touch.ask('text', this.transloco.translate('restaurant.voidReasonPrompt'), '');
    if (reason === null) return;
    if (!(await this.notice.ask(this.transloco.translate('restaurant.messages.confirmVoidCheck'), { danger: true }))) return;
    const fire: KitchenFireLine[] = [
      ...this.voidedSent(),
      ...this.cartItems().filter(i => i.sendToKitchen && i.sentQty > 0)
        .map(i => ({ productId: i.id, itemName: i.name, quantity: -i.sentQty, note: this.lineNoteText(i), station: i.station }))
    ];
    this.isSaving.set(true);
    this.restaurant.voidCheck(c.checkId, c.version, reason.trim() || null, fire).subscribe({
      next: (r) => {
        this.isSaving.set(false);
        if (r.tickets?.length && this.settings()?.printKitchenTickets) this.printKitchenTickets(r.tickets, fire, c);
        this.notice.say(this.transloco.translate('restaurant.messages.voided'), 'success');
        this.closeCheck();
      },
      error: (err) => {
        this.isSaving.set(false);
        this.showApiError(err);
      }
    });
  }

  // ---- Paying a check: saved (and sent) first, then paid as an order; the receipt prints ----
  async payCheck(): Promise<void> {
    const c = this.check();
    const locationId = this.locationId();
    if (!c || this.cartItems().length === 0 || this.isSaving()) return;
    if (!locationId) {
      this.notice.say(this.transloco.translate(this.locations().length ? 'pos.messages.selectLocation' : 'pos.messages.noLocation'), 'warning');
      return;
    }
    if (this.discountLimitProblem()) {
      this.alertLimit();
      return;
    }
    if (!this.isFullyPaid()) {
      this.notice.say(this.transloco.translate(this.remaining() < 0 ? 'pos.messages.overpaid' : 'pos.messages.paymentRequired',
        { remaining: Math.abs(this.remaining()).toFixed(3) }), 'warning');
      return;
    }
    if (this.dirty() || c.checkId === 0) {
      if (!(await this.saveCheck())) return;
    }
    const saved = this.check()!;
    const customer = this.selectedCustomer() ?? this.walkInCustomer;
    const items = this.allItems();
    // The same order date as the retail POS sends (yyyy-MM-dd HH:mm:ss)
    const orderDate = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const order: OrderDto = {
      orderDate,
      orderStatusId: 1,
      paymentStatusId: 1,
      customerId: customer.customerId,
      customerName: customer.customerName,
      customerEmail: customer.email,
      customerPhone: saved.customerPhone || customer.phone,
      shippingAddress: saved.deliveryAddress || customer.customerAddress,
      city: '',
      subTotal: round3(this.subtotal()),   // before discounts
      shippingFee: 0,
      locationId,
      totalAmount: this.total(),
      discountAmount: this.orderDiscount(),
      OrderDetails: items.map(item => ({
        ProductId: item.id,
        Quantity: item.qty,
        UnitPrice: item.price,
        Discount: this.lineDiscount(item),   // amount off this line by the cashier (the server works the offers out again)
        UnitBarcode: item.barcode || null,   // the unit sold; the API converts it to base units
      })),
      Payments: this.payments().map(p => ({ PaymentMethodId: p.methodId, Amount: p.amount }))
    };

    this.isSaving.set(true);
    this.restaurant.payCheck(saved.checkId, { version: saved.version, order, lineNotes: items.map(i => this.lineNoteText(i)) }).subscribe({
      next: (response) => {
        this.isSaving.set(false);
        this.lastSavedOrderId.set(response.id);
        this.lastSale.set({ id: response.id, total: this.total(), change: this.change() });
        this.payOpen.set(false);
        this.loadStock();   // the sale has been taken out of the location's stock
        this.closeCheck();
        if (this.terminal()?.autoPrint !== false) this.printReceipt(response.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Database Save Error:', err);
        if (err.status === 403 && err.error?.code === 'terminal') { this.terminalService.check(this.locationId()); return; }
        if (err.status === 403) return; // already reported by the interceptor
        this.notice.say(this.transloco.translate('pos.messages.saveFailed') + (err.error?.message ? '\n' + err.error.message : ''), 'error');
      }
    });
  }

  // Straight to the print dialog; also the reprint button for the last order paid
  printReceipt(orderId: number | null = this.lastSavedOrderId()): void {
    if (!orderId) return;
    this.isPrinting.set(true);
    this.orderService.getReceipt(orderId, this.language.current()).subscribe({
      next: (blob) => {
        this.isPrinting.set(false);
        printPdf(blob);
      },
      error: (err) => {
        this.isPrinting.set(false);
        console.error('Receipt error:', err);
        // The order itself is saved; only the receipt failed
        this.notice.say(this.transloco.translate('pos.messages.receiptFailed', { id: orderId }), 'error');
      }
    });
  }

  // ---- Printed slips (HTML): the kitchen tickets, the bill before payment ----

  serviceName(type: ServiceType | number | null | undefined): string {
    return this.transloco.translate(type === 1 ? 'restaurant.dineIn' : type === 3 ? 'restaurant.delivery' : 'restaurant.takeaway');
  }

  checkTitle(c: OpenCheck | RestaurantCheck): string {
    const where = c.serviceType === 1 && c.tableName ? this.transloco.translate('restaurant.tableN', { table: c.tableName }) : this.serviceName(c.serviceType);
    return c.label ? `${where} · ${c.label}` : where;
  }

  private printKitchenTickets(tickets: RestaurantTicketRef[], fire: KitchenFireLine[], c: OpenCheck): void {
    const rtl = this.language.current() === 'ar';
    const time = new Date().toLocaleTimeString(rtl ? 'ar' : 'en-GB', { hour: '2-digit', minute: '2-digit' });
    const pages = tickets.map(t => {
      const lines = fire.filter(f => (f.station ?? '') === (t.station ?? ''));
      const voids = lines.some(l => l.quantity < 0);
      const rows = lines.map(l => `<tr class="${l.quantity < 0 ? 'void' : ''}"><td class="qty">${l.quantity < 0 ? '−' + Math.abs(l.quantity) : l.quantity}</td>
        <td><div class="item">${escapeHtml(l.itemName)}</div>${l.note ? `<div class="note">${escapeHtml(l.note)}</div>` : ''}</td></tr>`).join('');
      return `<div style="page-break-after: always">
        <h1>#${t.ticketNo}${t.station ? ' · ' + escapeHtml(t.station) : ''}</h1>
        <h2>${escapeHtml(this.checkTitle({ ...c }))}</h2>
        <div class="muted">${escapeHtml(time)}${c.guests ? ' · ' + escapeHtml(this.transloco.translate('restaurant.guestsN', { count: c.guests })) : ''}</div>
        ${voids ? `<div class="void-banner">${escapeHtml(this.transloco.translate('restaurant.void'))}</div>` : ''}
        <div class="sep"></div><table>${rows}</table></div>`;
    }).join('');
    printHtml(this.transloco.translate('restaurant.kitchenTicket'), pages, { rtl });
  }

  // The bill to show the guests before they pay (not a receipt)
  printBill(): void {
    const c = this.check();
    if (!c || this.cartItems().length === 0) return;
    const rtl = this.language.current() === 'ar';
    const money = (v: number) => v.toFixed(3);
    const rows = this.allItems().map(i => `<tr><td class="qty">${i.isWeighed ? i.qty.toFixed(3) : i.qty}</td>
      <td>${escapeHtml(i.name)}${this.lineNoteText(i) ? `<div class="note">${escapeHtml(this.lineNoteText(i))}</div>` : ''}</td>
      <td class="amount">${money(this.lineNet(i))}</td></tr>`).join('');
    const line = (label: string, value: number, cls = '') => `<tr class="${cls}"><td colspan="2">${escapeHtml(label)}</td><td class="amount">${money(value)}</td></tr>`;
    const totals = [
      line(this.transloco.translate('common.subtotal'), this.subtotal()),
      this.lineDiscounts() + this.offerDiscounts() > 0 ? line(this.transloco.translate('pos.itemDiscounts'), -(this.lineDiscounts() + this.offerDiscounts())) : '',
      this.orderDiscount() > 0 ? line(this.transloco.translate('pos.orderDiscount'), -this.orderDiscount()) : '',
      this.taxSettings().enabled ? line(this.transloco.translate(this.taxAdded() ? 'pos.tax' : 'pos.taxIncluded'), this.tax()) : '',
      line(this.transloco.translate('pos.totalPayable'), this.total(), 'total')
    ].join('');
    printHtml(this.transloco.translate('restaurant.bill'), `
      <h1>${escapeHtml(this.transloco.translate('restaurant.bill'))}</h1>
      <h2>${escapeHtml(this.checkTitle(c))}</h2>
      <div class="muted">${escapeHtml(this.currentDate())}${c.checkId ? ' · #' + c.checkId : ''}</div>
      <div class="sep"></div><table>${rows}</table><div class="sep"></div><table>${totals}</table>
      <div class="sep"></div><div class="muted">${escapeHtml(this.transloco.translate('restaurant.billNotReceipt'))}</div>`, { rtl });
  }

  protected showApiError(err: any): void {
    if (err?.status === 403 && !err?.error?.message) return; // already reported by the interceptor
    this.notice.say(err?.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }

  // A clean check: no lines, payments, discounts or tip; the start customer
  protected resetCart(): void {
    this.cartItems.set([]);
    this.voidedSent.set([]);
    this.customerSearchControl.reset();
    this.customerSearchResults.set([]);
    this.selectedCustomer.set(this.startCustomer());
    this.payments.set([]);
    this.tendered.set(null);
    this.change.set(0);
    this.orderDiscountPercent.set(null);
    this.orderDiscountAmount.set(null);
    this.tip.set(null);
    this.splitting.set(false);
    this.movingTable.set(false);
    this.modifierDialog.set(null);
  }
}

export interface PaymentLine {
  methodId: number;
  amount: number;     // the part of the total this payment covers (what the order books)
  received?: number;  // what the customer handed over: cash above the amount is given back as change
}

export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}
