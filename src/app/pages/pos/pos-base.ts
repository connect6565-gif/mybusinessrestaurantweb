import { CartItem } from './../../shared/interfaces/cart-item';
import { WhatsAppService } from '../../core/services/whatsapp/whatsapp-service';
import { afterNextRender, computed, Directive, effect, HostListener, inject, signal, untracked } from '@angular/core';
import { BarcodeDto } from '../../shared/dto/barcode-dto';
import { Product } from '../../shared/interfaces/product';
import { Productservice } from '../../core/services/product/productservice';
import { FormControl } from '@angular/forms';
import { debounceTime, distinctUntilChanged, switchMap, filter, catchError, of, forkJoin } from 'rxjs';
import { ProductSearchDto } from '../../shared/dto/product-search-dto';
import { HeldOrder, OrderDto, PaymentMethod } from '../../shared/dto/order-dto';
import { LanguageService } from '../../core/i18n/languageservice';
import { printPdf } from '../../shared/utils/print-pdf';
import { Order } from '../../core/services/order/order';
import { ICustomer } from '../../shared/interfaces/customer';
import { Customerservice } from '../../core/services/customer/customerservice';
import { TranslocoService } from '@jsverse/transloco';
import { ProductDto } from '../../shared/dto/product-dto';
import { LocationService } from '../../core/services/location/locationservice';
import { UserStateService } from '../../core/services/auth/user-state-service';
import { ILocation } from '../../shared/interfaces/location';
import { Stockservice } from '../../core/services/Inventory/stockservice';
import { Router } from '@angular/router';
import { Settingsservice, TaxSettings } from '../../core/services/settings/settingsservice';
import { lineTaxes } from '../../shared/utils/tax';
import { applyOffers, offersOn, PosOffer } from '../../shared/utils/offers';
import { offerSummary } from '../offers/offer-summary';
import { OfferService } from '../../core/services/sales/offerservice';

import { NoticeService } from '../../core/services/notice/notice-service';
import { PosTerminalService } from '../../core/services/pos/pos-terminal-service';
import { TouchService } from '../../shared/components/touch/touch-service';
import { LotService } from '../../core/services/Inventory/lotservice';
import { LoyaltyService } from '../../core/services/sales/loyaltyservice';
import { LoyaltyPosMember } from '../../shared/interfaces/loyalty';
import { firstValueFrom } from 'rxjs';
// Everything a POS screen does with a sale - location and stock, cart, discounts and the role's limit,
// customer, payments, saving the order, the receipt, holding and resuming carts - shared by every POS
// design (Pos: list and barcode; PosGrid: category and product pictures). They all save the same
// orders, order details and payments, and hold carts in the same format, so a cart held on one
// design can be resumed on the other, and switchDesign() carries an open cart across.
@Directive()
export abstract class PosBase {
  protected readonly notice = inject(NoticeService);   // messages (shared/components/notice-host)
  protected readonly whatsApp = inject(WhatsAppService);   // Send on WhatsApp (shared/components/whatsapp-host)
  productService = inject(Productservice);
  orderService = inject(Order);
  customerService = inject(Customerservice);
  protected readonly transloco = inject(TranslocoService);
  private readonly locationService = inject(LocationService);
  private readonly userState = inject(UserStateService);
  private readonly stockService = inject(Stockservice);
  protected readonly language = inject(LanguageService);
  private readonly router = inject(Router);
  private readonly settingsService = inject(Settingsservice);
  private readonly offerService = inject(OfferService);
  // The web POS terminal of the location (its receipt settings, its X / Z); turned off: the POS shows it (PosTerminalGate)
  protected readonly terminalService = inject(PosTerminalService);
  // Touch mode: the on-screen pad types into the fields, bigger buttons (shared/components/touch)
  protected readonly touch = inject(TouchService);
  readonly terminal = this.terminalService.terminal;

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
  private offerEligible(item: CartItem): boolean {
    return !this.isSpecial(item) && !item.isWeighed && (item.factor ?? 1) === 1 && this.lineDiscount(item) === 0
      && item.qty === Math.floor(item.qty);
  }

  readonly offerResults = computed(() => {
    const items = this.cartItems();
    if (!this.offers().length || !items.length) return items.map(() => ({ discount: 0, offerId: null as number | null }));
    return applyOffers(this.offers(),
      items.map(i => ({ productId: i.id, qty: i.qty, price: i.price, eligible: this.offerEligible(i) })), this.today());
  });

  // What the offer took off the line, and its name
  offerDiscount(item: CartItem): number {
    const index = this.cartItems().indexOf(item);
    return index >= 0 ? this.offerResults()[index]?.discount ?? 0 : 0;
  }

  offerName(item: CartItem): string | null {
    const index = this.cartItems().indexOf(item);
    const id = index >= 0 ? this.offerResults()[index]?.offerId : null;
    const offer = id ? this.offers().find(o => o.offerId === id) : undefined;
    if (!offer) return null;
    return (this.transloco.getActiveLang() === 'ar' ? (offer.nameAr || offer.nameEn) : (offer.nameEn || offer.nameAr)) ?? null;
  }

  readonly offerDiscounts = computed(() => round3(this.offerResults().reduce((sum, r) => sum + r.discount, 0)));

  // The first offer (by priority) running today on each product, for the product tiles / search results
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

  // Stock on hand at the selected location per product, in base units (a sale takes stock out;
  // the API refuses an order that needs more than is on hand)
  stockByItem = signal<Map<number, number>>(new Map());
  // Until the stock has loaded nothing is blocked (the API still checks when saving)
  stockLoaded = signal(false);
  isSaving = signal(false);
  isPrinting = signal(false);

  // ---- Held orders of the selected location ----
  heldOrders = signal<HeldOrder[]>([]);
  showHeld = signal(false);
  isHolding = signal(false);

  // ---- Payment: taken before the order is saved; the payments must cover the total ----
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
  // The payment dialog (PosPayment) and the sale saved last, with the change to give back (PosCheckout shows it)
  readonly payOpen = signal(false);
  readonly lastSale = signal<{ id: number; total: number; change: number } | null>(null);

  barcode = '';
  product: Product | null = null;
  barcodeControl = new FormControl('', { nonNullable: true });
  cartItems = signal<CartItem[]>([]);
  lastOrderId = signal<number | null>(null);
  // The last order saved at this till: its receipt can be printed again after the cart was cleared
  lastSavedOrderId = signal<number | null>(null);

  searchControl = new FormControl('');
  searchResults = signal<ProductDto[]>([]);
  selectedIndex = signal<number>(-1);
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
    this.restoreSwitchedCart();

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
    // The scanner types into the barcode box: it has the focus as soon as the page shows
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
        this.loadStock();
        this.loadOffers();
        this.loadHeldOrders();
        this.loadSerialProducts();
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

    // Product search subscription
    this.searchControl.valueChanges.pipe(
      debounceTime(300),
      distinctUntilChanged(),
      filter(val => (val?.length ?? 0) > 2),
      switchMap(val => {
        // Wrap the string into the DTO object for the body
        const searchDto: ProductSearchDto = { searchTerm: val!, locationId: this.locationId() };

        // 👇 Attach catchError directly to the API observable stream
        return this.productService.productGetByName(searchDto).pipe(
          catchError((err) => {
            console.error('Search error caught internally:', err);
            // Reset your UI state right here when an error happens
            this.searchResults.set([]);
            this.selectedIndex.set(-1);
            // Return an empty array observable to keep the main outer stream alive
            return of([]);
          })
        );
      })
    ).subscribe({
      next: (products) => {
        // If an error happened, 'products' will be the [] emitted by of([]) above
        this.searchResults.set(products);
        this.selectedIndex.set(-1);
      }
      // 💡 Removed the error block from here because errors are now safely caught inside switchMap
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
        // "Walk-in Customer" can be searched for too (in either language)
        const walkInNames = [this.walkInCustomer.customerName, this.transloco.translate('pos.walkInCustomer')].map(n => n.toLowerCase());
        const walkIn = walkInNames.some(n => n.includes(searchTerm)) ? [this.walkInCustomer] : [];
        this.customerSearchResults.set([...walkIn, ...filtered]);
      }
      this.selectedCustomerIndex.set(-1);
    });
  }

  handleKeyDown(event: KeyboardEvent) {
    const results = this.searchResults();
    if (results.length === 0) return;
    if (event.key === 'Escape') {
      this.searchResults.set([]);
      return;
    }
    if (event.key === 'ArrowDown') {
      this.selectedIndex.update(i => (i < results.length - 1 ? i + 1 : i));
      event.preventDefault();
    } else if (event.key === 'ArrowUp') {
      this.selectedIndex.update(i => (i > 0 ? i - 1 : i));
      event.preventDefault();
    } else if (event.key === 'Enter') {
      if (this.selectedIndex() !== -1) {
        this.selectProduct(results[this.selectedIndex()]);
      }
    }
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
      this.focusBarcode();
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
    this.selectedCustomer.set(customer.customerId === 0 || this.isWalkInRecord(customer) ? this.walkInCustomer : customer);
    this.customerSearchResults.set([]);
    this.customerSearchControl.setValue('', { emitEvent: false });
    this.focusBarcode();
  }

  // The customer a new sale starts with: the terminal's default customer, else walk-in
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

  // Back to the barcode box (txtBarcode in both designs), ready for the next scan
  // Ready for the scanner; in touch mode without opening the pad (a tap on the box opens it)
  protected focusBarcode(): void {
    setTimeout(() => this.touch.focusQuietly(document.getElementById('txtBarcode') as HTMLInputElement | null));
  }

  selectProduct(product: ProductDto) {
    const cartItem: CartItem = {
      id: product.productId,
      barcode: product.unitBarcode,
      name: product.productName,
      ...this.priceOf(product),
      stock: 1,
      factor: this.factorOf(product.unitFactor),
      qty: 1,
      isWeighed: !!product.isWeighed
    };

    if (cartItem.isWeighed) {
      // Picked without a scale sticker: the cashier enters the weight
      this.askWeight(cartItem.name).then(kg => { if (kg) this.addWeighed(cartItem, kg); });
    } else if (this.isSerialItem(cartItem)) {
      this.askSerialAndAdd(cartItem);
    } else if (this.checkStock(cartItem.id, cartItem.name, cartItem.factor)) {
      this.addToCart(cartItem);
    }
    // Clean up
    this.searchResults.set([]);
    this.searchControl.setValue('', { emitEvent: false });
    this.focusBarcode();
  }


  // Derived state (Automatic calculation)
  subtotal = computed(() =>
    this.cartItems().reduce((acc, item) => acc + (item.price * item.qty), 0)
  );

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
    return this.cartItems().some(i => this.overLimit(this.lineDiscount(i), this.lineGross(i)))
      || this.overLimit(this.lineDiscounts() + this.orderDiscount(), this.subtotal());
  }

  lineGross(item: CartItem): number {
    return round3(item.price * item.qty);
  }

  // A special price is final: no discount on the line, and the order discount does not come off it
  isSpecial(item: CartItem): boolean {
    return item.priceSource === 'S';
  }

  // The price at the till's location, as the cart keeps it
  protected priceOf(p: { unitSell: number; regularPrice?: number | null; priceSource?: 'S' | 'L' | 'R' | null; specialTo?: string | null; taxRate?: number | null }):
    Pick<CartItem, 'price' | 'regularPrice' | 'priceSource' | 'specialTo' | 'taxRate'> {
    return { price: p.unitSell, regularPrice: p.regularPrice ?? p.unitSell, priceSource: p.priceSource ?? null, specialTo: p.specialTo ?? null,
             taxRate: p.taxRate ?? 0 };
  }

  // The price before is shown (crossed out) when the line sells below it
  priceBefore(item: CartItem): number | null {
    return item.regularPrice != null && item.regularPrice > item.price ? item.regularPrice : null;
  }

  lineDiscount(item: CartItem): number {
    if (this.isSpecial(item)) return 0;
    const gross = this.lineGross(item);
    if (item.discountPercent) return round3(gross * item.discountPercent / 100);
    if (item.discountAmount) return Math.min(round3(item.discountAmount), gross);
    return 0;
  }

  // After the cashier's discount and the offer
  lineNet(item: CartItem): number {
    return round3(this.lineGross(item) - this.lineDiscount(item) - this.offerDiscount(item));
  }

  readonly lineDiscounts = computed(() => round3(this.cartItems().reduce((sum, i) => sum + this.lineDiscount(i), 0)));
  readonly linesNet = computed(() => round3(this.subtotal() - this.lineDiscounts() - this.offerDiscounts()));
  // What the order discount can come off: the lines not at a special price
  readonly discountableNet = computed(() => round3(this.cartItems().filter(i => !this.isSpecial(i)).reduce((sum, i) => sum + this.lineNet(i), 0)));
  readonly hasSpecials = computed(() => this.cartItems().some(i => this.isSpecial(i)));

  readonly orderDiscount = computed(() => {
    const net = this.discountableNet();
    const percent = this.orderDiscountPercent();
    if (percent) return round3(net * percent / 100);
    const amount = this.orderDiscountAmount();
    return amount ? Math.min(round3(amount), net) : 0;
  });

  // The tax of the cart, as the server works it out (shared/utils/tax.ts); the order discount does not come
  // off special prices. Inside the prices, or added to the total when the prices do not include it.
  readonly tax = computed(() => {
    const s = this.taxSettings();
    const items = this.cartItems();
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

  setLineDiscount(line: CartItem, text: string): void {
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
    }
    input.value = this.discountText(this.orderDiscountPercent(), this.orderDiscountAmount());
  }

  // A cart line is one product in one unit: the same product scanned as a carton is a separate line
  lineKey(item: CartItem): string {
    return item.id + '|' + (item.barcode ?? '');
  }

  stockOf(productId: number): number {
    return this.stockByItem().get(productId) ?? 0;
  }

  protected factorOf(factor: number | null | undefined): number {
    return factor && factor > 0 ? factor : 1;
  }

  // Pieces of the product already in the cart, over all its units
  private inCartPieces(productId: number): number {
    return this.cartItems()
      .filter(i => i.id === productId)
      .reduce((sum, i) => sum + i.qty * this.factorOf(i.factor), 0);
  }

  // How many more of this unit can still be added: what is on hand minus what is in the cart
  availableToAdd(productId: number, factor?: number | null): number {
    const pieces = this.stockOf(productId) - this.inCartPieces(productId);
    return Math.max(0, Math.floor(pieces / this.factorOf(factor)));
  }

  // On hand at the location, counted in the unit of the cart line
  onHandInUnit(item: CartItem): number {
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

  // Enough on hand for this weight (on top of what is in the cart already)
  protected checkWeightStock(productId: number, name: string, kg: number, factor?: number | null): boolean {
    if (!this.stockLoaded()) return true;
    const left = this.stockOf(productId) - this.inCartPieces(productId);
    if (left + 0.0005 >= kg * this.factorOf(factor)) return true;
    this.notice.say(this.transloco.translate('pos.messages.outOfStockWeight', { name, onHand: Math.max(0, left).toFixed(3) }), 'warning');
    return false;
  }

  // The cashier types the weight (no scale sticker) on the pad; null when cancelled or not a weight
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

  // A weighed line: a second sticker of the same product adds its weight to the line
  protected addWeighed(line: CartItem, kg: number): void {
    if (!this.checkWeightStock(line.id, line.name, kg, line.factor)) return;
    const key = this.lineKey(line);
    this.cartItems.update(items => items.some(i => this.lineKey(i) === key)
      ? items.map(i => this.lineKey(i) === key ? { ...i, qty: round3(i.qty + kg) } : i)
      : [...items, { ...line, qty: kg, isWeighed: true }]);
  }

  // Several pieces at once (a scale sticker of an item sold by quantity)
  protected addCount(line: CartItem, count: number): void {
    if (count < 1) return;
    if (this.stockLoaded() && this.availableToAdd(line.id, line.factor) < count) {
      const onHand = Math.floor(this.stockOf(line.id) / this.factorOf(line.factor));
      this.notice.say(this.transloco.translate('pos.messages.outOfStock', { name: line.name, onHand }), 'warning');
      return;
    }
    const key = this.lineKey(line);
    this.cartItems.update(items => items.some(i => this.lineKey(i) === key)
      ? items.map(i => this.lineKey(i) === key ? { ...i, qty: i.qty + count } : i)
      : [...items, { ...line, qty: count }]);
  }

  // Corrects the weight of a weighed line (typed in)
  async changeWeight(line: CartItem): Promise<void> {
    const kg = await this.askWeight(line.name, line.qty);
    if (!kg) return;
    const key = this.lineKey(line);
    const others = this.cartItems().filter(i => i.id === line.id && this.lineKey(i) !== key)
      .reduce((sum, i) => sum + i.qty * this.factorOf(i.factor), 0);
    if (this.stockLoaded() && this.stockOf(line.id) - others + 0.0005 < kg * this.factorOf(line.factor)) {
      this.notice.say(this.transloco.translate('pos.messages.outOfStockWeight',
        { name: line.name, onHand: Math.max(0, this.stockOf(line.id) - others).toFixed(3) }), 'warning');
      return;
    }
    this.cartItems.update(items => items.map(i => this.lineKey(i) === key ? { ...i, qty: kg } : i));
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


  totalItems = computed(() => {
    return this.cartItems().reduce((acc, item) => acc + (item.isWeighed ? 1 : item.qty), 0);
  });

  search() {
    const value = this.barcodeControl.value.trim();
    if (!value) return;

    this.productService.productGetByBarcode({ barcode: value, locationId: this.locationId() }).subscribe({
      next: (product) => {
        // The API answers an unknown barcode with an empty product: it may be a serial number
        if (!product || !product.productId) {
          this.barcodeControl.reset();
          this.sellBySerial(value);
          return;
        }
        const cartItem: CartItem = {
          id: product.productId,
          barcode: product.unitBarcode,
          name: product.productName,
          ...this.priceOf(product),
          stock: 1,
          factor: this.factorOf(product.unitFactor),   // a scanned carton counts as its pieces
          qty: 1,
          isWeighed: !!product.isWeighed
        };

        if (cartItem.isWeighed) {
          // A scale sticker carries the weight; the product's own barcode does not: ask for it
          if (product.scaleQuantity && product.scaleQuantity > 0) this.addWeighed(cartItem, round3(product.scaleQuantity));
          else this.askWeight(cartItem.name).then(kg => { if (kg) this.addWeighed(cartItem, kg); });
        } else if (product.scaleQuantity && product.scaleQuantity > 0) {
          // A scale sticker of an item sold by quantity: the pieces it printed
          this.addCount(cartItem, Math.round(product.scaleQuantity));
        } else if (this.isSerialItem(cartItem)) {
          // Tracked by serial: the unit's serial is scanned
          this.barcodeControl.reset();
          this.askSerialAndAdd(cartItem);
          return;
        } else if (this.checkStock(cartItem.id, cartItem.name, cartItem.factor)) {
          this.updateCart(cartItem);
        }
        this.barcodeControl.reset();
        this.focusBarcode();
      },
      error: (err) => {
        if (err.status === 404) {
                    this.notice.say(this.transloco.translate('pos.messages.invalidBarcode'), 'warning');
        } else {
          console.error('Unexpected error:', err);
        }
        this.barcodeControl.reset();
        this.focusBarcode();
      }
    });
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
  readonly canPayWithPoints = computed(() => !!this.loyaltyMethod() && !!this.member()?.canUse && this.cartItems().length > 0
    && !this.lastOrderId() && this.remaining() > 0);

  private loadMember(customerId: number): void {
    if (!customerId) { this.applyMember(null); return; }
    this.loyaltyService.find(null, customerId).subscribe({
      next: (m) => { if (this.selectedCustomer()?.customerId === customerId) this.applyMember(m); },
      error: () => this.applyMember(null)   // 404: not a member
    });
  }

  private applyMember(m: LoyaltyPosMember | null): void {
    this.member.set(m);
    if (this.lastOrderId()) return;
    // The tier's discount: on the order when it has none; off again with the member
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
    if (!m?.canUse || !method || this.lastOrderId()) return;
    const points = this.pointsForRest();
    if (points <= 0 || points < m.minRedeem) {
      this.notice.say(this.transloco.translate('pos.loyalty.minRedeem', { min: m.minRedeem }), 'warning');
      return;
    }
    this.payments.update(list => [...list, { methodId: method.paymentMethodId, amount: round3(points * m.pointValue) }]);
    this.change.set(0);
  }

  // A loyalty card (or a member's phone): its customer becomes the sale's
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

  // ---- Serial numbers (products tracked by serial: each unit's serial is scanned) ----
  private readonly lotService = inject(LotService);
  readonly serialIds = signal(new Set<number>());

  private loadSerialProducts(): void {
    this.lotService.trackedProducts().subscribe({
      next: (list) => this.serialIds.set(new Set((list ?? []).filter(x => x.trackSerials).map(x => x.productId))),
      error: () => { }
    });
  }

  isSerialItem(item: { id: number }): boolean {
    return this.serialIds().has(item.id);
  }

  // A serial for a line of the product (scanned or typed), checked to be in stock here and not in the sale yet
  private async askSerialAndAdd(item: CartItem): Promise<void> {
    if (this.lastOrderId()) return;
    const text = await this.touch.ask('text', this.transloco.translate('pos.serials.scanFor', { name: item.name }), '');
    const serial = (text ?? '').trim();
    if (!serial) { this.focusBarcode(); return; }
    const found = await this.checkSerial(serial, item.id);
    if (found) this.addSerialUnit(item, serial);
    this.focusBarcode();
  }

  // A scanned code that is no barcode: a serial of a product tracked by serial, in stock here
  private async sellBySerial(code: string): Promise<void> {
    const locationId = this.locationId();
    const found = locationId ? await firstValueFrom(this.lotService.findSerial(code, locationId)).catch(() => null) : null;
    if (!found) {
      // Not a serial either: a loyalty member card
      if (await this.findMemberCard(code)) return;
      this.notice.say(this.transloco.translate('pos.messages.invalidBarcode'), 'warning');
      this.focusBarcode();
      return;
    }
    if (!(await this.checkSerial(code, found.productId, found))) { this.focusBarcode(); return; }
    const product = await firstValueFrom(this.productService.productGetByBarcode({ barcode: found.unitBarcode ?? '', locationId: this.locationId() }))
      .catch(() => null);
    if (!product?.productId) {
      this.notice.say(this.transloco.translate('pos.messages.invalidBarcode'), 'warning');
      this.focusBarcode();
      return;
    }
    this.addSerialUnit({
      id: product.productId,
      barcode: product.unitBarcode,
      name: product.productName,
      ...this.priceOf(product),
      stock: 1,
      factor: this.factorOf(product.unitFactor),
      qty: 1,
      isWeighed: false
    }, found.serialNo);
    this.focusBarcode();
  }

  // The serial is the product's, in stock at this location and not in the sale already
  private async checkSerial(serial: string, productId: number, known?: { productId: number; serialNo: string; problem: string | null }): Promise<boolean> {
    const locationId = this.locationId();
    if (!locationId) return false;
    const found = known ?? await firstValueFrom(this.lotService.findSerial(serial, locationId)).catch(() => null);
    let problem: string | null = null;
    if (!found) problem = 'pos.serials.notFound';
    else if (found.productId !== productId) problem = 'pos.serials.otherProduct';
    else if (found.problem === 'elsewhere') problem = 'pos.serials.elsewhere';
    else if (found.problem) problem = 'pos.serials.out';
    else if (this.cartItems().some(i => (i.serials ?? []).some(s => s.toLowerCase() === found.serialNo.toLowerCase()))) problem = 'pos.serials.inCart';
    if (problem) {
      this.notice.say(this.transloco.translate(problem, { serial }), 'warning');
      return false;
    }
    return true;
  }

  // One more unit of the line (its serial), or a new line
  private addSerialUnit(item: CartItem, serial: string): void {
    const key = this.lineKey(item);
    this.cartItems.update(items => {
      const existing = items.find(i => this.lineKey(i) === key);
      if (existing) {
        return items.map(i => this.lineKey(i) === key ? { ...i, qty: (i.serials?.length ?? i.qty) + 1, serials: [...(i.serials ?? []), serial] } : i);
      }
      return [...items, { ...item, qty: 1, serials: [serial] }];
    });
  }

  private removeLastSerial(line: CartItem): void {
    const key = this.lineKey(line);
    this.cartItems.update(items => items.map(i => {
      if (this.lineKey(i) !== key || i.qty <= 1) return i;
      const serials = (i.serials ?? []).slice(0, -1);
      return { ...i, qty: i.qty - 1, serials };
    }));
  }

  private updateCart(newItem: any) {
    this.cartItems.update(items => {
      const key = this.lineKey(newItem);
      const existing = items.find(i => this.lineKey(i) === key);
      if (existing) {
        return items.map(i =>
          this.lineKey(i) === key ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...items, newItem];
    });
  }

  addToCart(product: any) {
    this.cartItems.update(items => {
      // 1. Check if the product is already in the cart
      const key = this.lineKey(product);
      const existingItem = items.find(item => this.lineKey(item) === key);

      if (existingItem) {
        // 2. If it exists, return a new array with that item's quantity incremented
        return items.map(item =>
          this.lineKey(item) === key
            ? { ...item, qty: item.qty + 1 }
            : item
        );
      }

      // 3. If it's new, append it to the array
      return [...items, { ...product, qty: 1 }];
    });
  }

  updateQuantity(line: CartItem, change: number) {
    // Tracked by serial: + scans the next unit's serial, - takes the last one off
    if (this.isSerialItem(line)) {
      if (change > 0) this.askSerialAndAdd(line);
      else this.removeLastSerial(line);
      return;
    }
    const key = this.lineKey(line);
    this.cartItems.update(items => {
      return items.map(item => {
        if (this.lineKey(item) === key) {
          const newQty = item.qty + change;

          // Prevent quantity from going below 1 (or 0 if you want to remove it)
          if (newQty < 1) return item;

          // Not more than the location has (the API checks again when the order is saved)
          if (change > 0 && !this.checkStock(item.id, item.name, item.factor)) return item;

          return { ...item, qty: newQty };
        }
        return item;
      });
    });
  }

  // The quantity of a line typed on the pad (touch the number): not below 1, not more than the location has
  async editQuantity(line: CartItem): Promise<void> {
    if (line.isWeighed) { this.changeWeight(line); return; }
    if (this.lastOrderId()) return;
    if (this.isSerialItem(line)) {
      this.notice.say(this.transloco.translate('pos.serials.useScan', { name: line.name }), 'info');
      return;
    }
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
    if (qty > current.qty && this.stockLoaded() && this.availableToAdd(current.id, current.factor) < qty - current.qty) {
      const onHand = Math.floor(this.stockOf(current.id) / this.factorOf(current.factor));
      this.notice.say(this.transloco.translate('pos.messages.outOfStock', { name: current.name, onHand }), 'warning');
      return;
    }
    this.cartItems.update(items => items.map(i => this.lineKey(i) === key ? { ...i, qty } : i));
  }

  async removeItem(line: CartItem) {
    if ((await this.notice.ask(this.transloco.translate('pos.messages.confirmRemoveItem'), { danger: true }))) {
      const key = this.lineKey(line);
      this.cartItems.update(items => items.filter(item => this.lineKey(item) !== key));
    }
  }

  onLocationChange(value: string | number | null): void {
    const id = Number(value) || null;
    this.locationId.set(id);
    this.terminalService.check(id);
    this.loadStock();
    this.loadOffers();
    this.loadHeldOrders();
    this.locationChanged();
    try {
      if (id) localStorage.setItem(this.locationStorageKey(), String(id));
    } catch { /* storage unavailable: just not remembered */ }
  }

  // The prices are those of the till's location: the cart takes them again (the picture POS also reloads its tiles)
  protected locationChanged(): void {
    this.repriceCart();
  }

  // The lines at the current location's prices (special, location or the unit's own); a line that comes
  // to a special price loses its discount (a special price is final)
  protected repriceCart(): void {
    const locationId = this.locationId();
    const barcodes = [...new Set(this.cartItems().map(i => i.barcode).filter(b => !!b))];
    if (!locationId || barcodes.length === 0 || this.lastOrderId()) return;
    forkJoin(barcodes.map(barcode => this.productService.productGetByBarcode({ barcode, locationId }).pipe(catchError(() => of(null)))))
      .subscribe(products => {
        if (this.locationId() !== locationId) return;
        const byBarcode = new Map(products.filter(p => !!p?.productId).map(p => [p!.unitBarcode, p!]));
        let changed = false;
        this.cartItems.update(items => items.map(item => {
          const p = byBarcode.get(item.barcode);
          if (!p) return item;
          const price = this.priceOf(p);
          if (price.price === item.price && price.priceSource === item.priceSource) return item;
          changed = true;
          return price.priceSource === 'S'
            ? { ...item, ...price, discountPercent: null, discountAmount: null }
            : { ...item, ...price };
        }));
        if (changed) this.notice.say(this.transloco.translate('pos.messages.repriced'), 'info');
      });
  }

  private locationStorageKey(): string {
    return 'pos.location.' + (this.userState.currentUser()?.userId ?? '');
  }

  private rememberedLocationId(): number | null {
    try {
      return Number(localStorage.getItem(this.locationStorageKey())) || null;
    } catch {
      return null;
    }
  }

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
    if (!cash || this.lastOrderId()) return;
    this.payMethodId.set(cash);
    this.tendered.set(amount);
    this.addPayment();
  }

  // One touch: what is left paid in cash, and the sale saved
  exactCashAndSave(): void {
    if (this.cartItems().length === 0 || this.lastOrderId() || this.isSaving()) return;
    if (this.remaining() > 0) this.payCash(null);
    if (this.isFullyPaid()) this.saveOrder();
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

  saveOrder() {
    const items = this.cartItems();
    // Saved already (start a new order first), or still saving: don't take the stock out twice
    if (items.length === 0 || this.lastOrderId() || this.isSaving()) return;

    const locationId = this.locationId();
    if (!locationId) {
      this.notice.say(this.transloco.translate(this.locations().length ? 'pos.messages.selectLocation' : 'pos.messages.noLocation'), 'warning');
      return;
    }

    // No customer chosen = a walk-in sale (customer 0: the API books it on the Walk-in Customer record)
    const customer = this.selectedCustomer() ?? this.walkInCustomer;

    if (this.discountLimitProblem()) {
      this.alertLimit();
      return;
    }

    // The payment comes first: it must cover the total exactly
    if (!this.isFullyPaid()) {
      this.notice.say(this.transloco.translate(this.remaining() < 0 ? 'pos.messages.overpaid' : 'pos.messages.paymentRequired',
        { remaining: Math.abs(this.remaining()).toFixed(3) }), 'warning');
      return;
    }

    var today = new Date().toISOString().slice(0, 19).replace('T', ' ');

    const orderPayload: OrderDto = {
      orderDate: today,
      orderStatusId: 1,
      paymentStatusId: 1,
      customerId: customer.customerId,
      customerName: customer.customerName,
      customerEmail: customer.email,
      customerPhone: customer.phone,
      shippingAddress: customer.customerAddress,
      city: "", // Optional: Add city if needed
      subTotal: round3(this.subtotal()),   // before discounts
      shippingFee: 0, // Set shipping fee if applicable
      locationId,   // the selected location of the cashier
      totalAmount: this.total(),
      discountAmount: this.orderDiscount(),
      OrderDetails: items.map(item => {
        return {
          ProductId: item.id,
          Quantity: item.qty,
          UnitPrice: item.price,
          Discount: this.lineDiscount(item),   // amount off this line by the cashier (the server works the offers out again)
          UnitBarcode: item.barcode || null,   // the unit sold; the API converts it to base units
        };
      }),
      Payments: this.payments().map(p => ({ PaymentMethodId: p.methodId, Amount: p.amount })),
      // The serials scanned (the API takes the oldest in stock for units of a serial product without one)
      Serials: items.flatMap(item => (item.serials ?? []).map(SerialNo => ({ ItemId: item.id, SerialNo })))
    };

    this.isSaving.set(true);
    this.orderService.saveOrder(orderPayload).subscribe({
      next: (response) => {
        this.isSaving.set(false);
        const sale = { id: response.id, total: this.total(), change: this.change() };
        this.payOpen.set(false);
        this.loadStock();   // the sale has been taken out of the location's stock
        // Ready for the next customer at once; the receipt of the saved order still prints (and reprints),
        // and the panel shows the sale with its change until New or the next item
        this.newOrder();
        this.lastSavedOrderId.set(sale.id);
        this.lastSale.set(sale);
        if (this.terminal()?.autoPrint !== false) this.printReceipt(response.id);
      },
      error: (err) => {
        this.isSaving.set(false);
        console.error('Database Save Error:', err);
        // The web POS was turned off at this location: the gate shows it
        if (err.status === 403 && err.error?.code === 'terminal') { this.terminalService.check(this.locationId()); return; }
        if (err.status === 403) return; // already reported by the interceptor
        // e.g. "Insufficient stock for item 9 at location 2 ..."
        this.notice.say(this.transloco.translate('pos.messages.saveFailed') + (err.error?.message ? '\n' + err.error.message : ''), 'error');
      }
    });
  }

  // Straight to the print dialog; also the reprint button for the last order saved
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

  loadHeldOrders(): void {
    const locationId = this.locationId();
    if (!locationId) {
      this.heldOrders.set([]);
      return;
    }
    this.orderService.getHeldOrders(locationId).subscribe({
      next: (list) => {
        if (this.locationId() === locationId) this.heldOrders.set(list);
      },
      error: (err) => console.error('Failed to load held orders', err)
    });
  }

  // Park the cart (lines and customer) so another sale can be served; nothing is saved as an order yet
  async holdOrder(): Promise<void> {
    const locationId = this.locationId();
    if (!locationId || this.cartItems().length === 0 || this.lastOrderId() || this.isHolding()) return;
    if (this.payments().length > 0) {
      this.notice.say(this.transloco.translate('pos.messages.holdWithPayments'), 'warning');
      return;
    }
    const customer = this.selectedCustomer();
    const suggested = customer && customer.customerId !== 0 ? customer.customerName : '';
    const note = await this.touch.ask('text', this.transloco.translate('pos.holdNotePrompt'), suggested ?? '');
    if (note === null) return;   // cancelled

    const cart: HeldCart = {
      items: this.cartItems(),
      customer,
      orderDiscountPercent: this.orderDiscountPercent(),
      orderDiscountAmount: this.orderDiscountAmount()
    };
    this.isHolding.set(true);
    this.orderService.holdOrder({
      locationId,
      customerId: customer?.customerId || null,
      customerName: customer?.customerName ?? null,
      note: note.trim().slice(0, 200) || null,
      itemCount: this.totalItems(),
      totalAmount: round3(this.total()),
      cart: JSON.stringify(cart)
    }).subscribe({
      next: () => {
        this.isHolding.set(false);
        this.newOrder();
        this.loadHeldOrders();
      },
      error: (err) => {
        this.isHolding.set(false);
        this.showApiError(err);
      }
    });
  }

  // Bring a held cart back; it leaves the held list (so no other till can resume it too)
  async resumeHeldOrder(held: HeldOrder): Promise<void> {
    const busyCart = this.cartItems().length > 0 && !this.lastOrderId();
    if (busyCart && !(await this.notice.ask(this.transloco.translate('pos.messages.confirmReplaceCart')))) return;

    this.orderService.takeHeldOrder(held.heldOrderId).subscribe({
      next: (taken) => {
        let cart: HeldCart | null = null;
        try {
          cart = JSON.parse(taken.cart ?? '');
        } catch {
          cart = null;
        }
        this.newOrder();
        if (!cart?.items?.length) {
          this.notice.say(this.transloco.translate('pos.messages.heldUnreadable'), 'warning');
        } else {
          this.cartItems.set(cart.items);
          this.orderDiscountPercent.set(cart.orderDiscountPercent ?? null);
          this.orderDiscountAmount.set(cart.orderDiscountAmount ?? null);
          // The customer as held; the walk-in customer when it is no longer known
          const customer = cart.customer
            ? this.availableCustomers().find(c => c.customerId === cart!.customer!.customerId) ?? cart.customer
            : null;
          if (customer && customer.customerId !== 0) this.selectCustomer(customer);
          this.repriceCart();   // a special price may have started or ended since it was held
        }
        this.showHeld.set(false);
        this.loadHeldOrders();
      },
      error: (err) => {
        this.loadHeldOrders();   // e.g. another till resumed it first
        this.showApiError(err);
      }
    });
  }

  async discardHeldOrder(held: HeldOrder): Promise<void> {
    const name = held.note || held.customerName || ('#' + held.heldOrderId);
    if (!(await this.notice.ask(this.transloco.translate('pos.messages.confirmDiscardHeld', { name }), { danger: true }))) return;
    this.orderService.discardHeldOrder(held.heldOrderId).subscribe({
      next: () => this.loadHeldOrders(),
      error: (err) => {
        this.loadHeldOrders();
        this.showApiError(err);
      }
    });
  }

  protected showApiError(err: any): void {
    if (err.status === 403) return; // already reported by the interceptor
    this.notice.say(err.error?.message || this.transloco.translate('messages.unexpectedError'), 'error');
  }

  // Pay (F9): the payment dialog, with what is left as the amount
  openPayment(): void {
    if (this.cartItems().length === 0 || this.lastOrderId()) return;
    if (!this.payMethodId()) this.payMethodId.set(this.cashMethodId() ?? this.posMethods()[0]?.paymentMethodId ?? null);
    this.tendered.set(null);
    this.payOpen.set(true);
  }

  // Keyboard: F2 barcode, F3 product search, F4 customer, F6 new order, F8 hold, F9 pay (in the dialog: save)
  @HostListener('window:keydown', ['$event'])
  onPosKey(event: KeyboardEvent): void {
    if (this.showCustomerAccount()) return;
    const focus = (id: string) => setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus());
    switch (event.key) {
      case 'F2': focus('txtBarcode'); break;
      case 'F3': focus('txtSearch'); break;
      case 'F4': focus('txtCustomer'); break;
      case 'F6': this.payOpen.set(false); this.newOrder(); break;
      case 'F8': if (!this.payOpen()) this.holdOrder(); break;
      case 'F9': if (!this.payOpen()) this.openPayment(); else if (this.isFullyPaid()) this.saveOrder(); break;
      case 'Escape': if (!this.payOpen()) return; this.payOpen.set(false); this.focusBarcode(); break;
      default: return;
    }
    event.preventDefault();
  }

  // Opens the other POS design with the cart as it is (lines, customer, discounts, payments)
  switchDesign(path: string): void {
    if (this.cartItems().length > 0 && !this.lastOrderId()) {
      const cart: SwitchedCart = {
        items: this.cartItems(),
        customer: this.selectedCustomer(),
        orderDiscountPercent: this.orderDiscountPercent(),
        orderDiscountAmount: this.orderDiscountAmount(),
        payments: this.payments()
      };
      try {
        sessionStorage.setItem(SWITCH_KEY, JSON.stringify(cart));
      } catch { /* storage unavailable: the other design starts empty */ }
    }
    this.router.navigate([path]);
  }

  private restoreSwitchedCart(): void {
    let cart: SwitchedCart | null = null;
    try {
      const text = sessionStorage.getItem(SWITCH_KEY);
      sessionStorage.removeItem(SWITCH_KEY);
      cart = text ? JSON.parse(text) : null;
    } catch {
      cart = null;
    }
    if (!cart?.items?.length) return;
    this.cartItems.set(cart.items);
    this.orderDiscountPercent.set(cart.orderDiscountPercent ?? null);
    this.orderDiscountAmount.set(cart.orderDiscountAmount ?? null);
    this.payments.set(cart.payments ?? []);
    if (cart.customer && cart.customer.customerId !== 0) this.selectedCustomer.set(cart.customer);
  }

  // "Clear all": empties the cart (after asking) with the payments and order discount that went with it;
  // the customer stays. A saved order on screen is finished, so it just starts a new one.
  async clearAll(): Promise<void> {
    if (this.cartItems().length === 0) return;
    if (this.lastOrderId()) {
      this.newOrder();
      return;
    }
    if (!(await this.notice.ask(this.transloco.translate('pos.messages.confirmClearAll'), { danger: true }))) return;
    this.cartItems.set([]);
    this.payments.set([]);
    this.tendered.set(null);
    this.change.set(0);
    this.orderDiscountPercent.set(null);
    this.orderDiscountAmount.set(null);
  }

  newOrder() {
    // The sale saved last is done with: its box (change, print, WhatsApp) and the Print button go until the next one
    this.lastSale.set(null);
    this.lastSavedOrderId.set(null);
    this.cartItems.set([]);
    this.searchControl.reset();
    this.customerSearchControl.reset();
    this.customerSearchResults.set([]);
    this.selectedCustomer.set(this.startCustomer());
    this.lastOrderId.set(null);
    this.payments.set([]);
    this.tendered.set(null);
    this.change.set(0);
    this.orderDiscountPercent.set(null);
    this.orderDiscountAmount.set(null);
    this.focusBarcode();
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

// What a held order keeps: the cart lines and the customer
export interface HeldCart {
  items: CartItem[];
  customer: ICustomer | null;
  orderDiscountPercent?: number | null;
  orderDiscountAmount?: number | null;
}

// A cart carried from one POS design to the other (sessionStorage, read once)
const SWITCH_KEY = 'pos.switchCart';
interface SwitchedCart extends HeldCart {
  payments?: PaymentLine[];
}
