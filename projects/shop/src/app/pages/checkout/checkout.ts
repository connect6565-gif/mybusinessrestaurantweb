import { Component, computed, effect, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Cartservice } from '@core/services/cart/cartservice';
import { UserStateService } from '@core/services/auth/user-state-service';
import { TranslocoDirective, TranslocoService } from '@jsverse/transloco';
import { environment } from '@core/environments/environment';
import { IOrderPlaced, IShopPaymentMethod } from '@shared/interfaces/iorder-payload';
import { PricePipe } from '@shared/pipes/price.pipe';
import { LoyaltyService } from '@core/services/sales/loyaltyservice';
import { LoyaltyPosMember } from '@shared/interfaces/loyalty';
import { ShopCatalog } from '../../shop/catalog';
import { MyAccountService } from '@core/services/shop/myaccountservice';
import { MyAccount } from '@shared/interfaces/my-account';

// Checkout: the saved cart becomes an online order. The API prices it, adds the shipping and takes
// it out of the shop location's stock. Cash on delivery for now; a card method shows as "coming soon"
// until a payment gateway is connected (card numbers are never typed into this page). A loyalty member sees their card,
// tier and points, and can pay part (or all) of the order with points.
@Component({
  selector: 'app-checkout',
  imports: [PricePipe, CommonModule, ReactiveFormsModule, TranslocoDirective, RouterLink],
  templateUrl: './checkout.html',
  styleUrl: './checkout.css',
})
export class Checkout implements OnInit {

  private fb = inject(FormBuilder);
  private router = inject(Router);
  public cartService = inject(Cartservice);
  private readonly userState = inject(UserStateService);
  private readonly transloco = inject(TranslocoService);
  private readonly loyalty = inject(LoyaltyService);
  private readonly catalog = inject(ShopCatalog);
  private readonly myAccount = inject(MyAccountService);
  readonly prefilled = signal(false);   // details came from the customer's account
  checkoutForm!: FormGroup;
  isSubmitting = signal<boolean>(false);
  estimatedDelivery = signal<string>('');
  placed = signal<IOrderPlaced | null>(null);
  placedCashOnDelivery = signal(false);
  placedMethod = signal('');
  placedEmail = signal('');
  placedCity = signal('');
  errorMessage = signal<string | null>(null);

  readonly paymentMethods = computed<IShopPaymentMethod[]>(() => this.cartService.info()?.paymentMethods ?? []);
  readonly isOpen = computed(() => this.cartService.info()?.isOpen ?? true);

  // The methods may arrive after the form is made (the page opened directly): choose the default then
  private readonly defaultMethod = effect(() => {
    const methods = this.paymentMethods().filter(m => m.isShopEnabled);
    const method = methods.find(m => m.isCashOnDelivery) ?? methods[0];
    if (method && this.checkoutForm && !this.checkoutForm.value.paymentMethodId)
      this.checkoutForm.patchValue({ paymentMethodId: method.paymentMethodId });
  });

  // ---- Loyalty: the signed-in customer's membership and the points paid with ----
  readonly member = signal<LoyaltyPosMember | null>(null);
  readonly usePoints = signal(false);
  readonly points = signal(0);
  readonly maxPoints = computed(() => {
    const m = this.member();
    if (!m?.canUse || !(m.pointValue > 0)) return 0;
    return Math.max(0, Math.min(m.pointsBalance, Math.floor(this.cartService.total() / m.pointValue + 1e-9)));
  });
  readonly pointsUsed = computed(() => this.usePoints() ? Math.min(Math.max(0, Math.floor(this.points() || 0)), this.maxPoints()) : 0);
  readonly pointsValue = computed(() => Math.round(this.pointsUsed() * (this.member()?.pointValue ?? 0) * 1000) / 1000);
  readonly toPay = computed(() => Math.round((this.cartService.total() - this.pointsValue()) * 1000) / 1000);
  readonly placedPointsValue = signal(0);

  toggleUsePoints(on: boolean): void {
    this.usePoints.set(on);
    if (on && !this.points()) this.points.set(this.maxPoints());
  }

  async ngOnInit() {
    this.initCheckoutForm();
    this.calculateDeliveryDate();
    this.loyalty.me().subscribe({ next: (m) => this.member.set(m), error: () => this.member.set(null) });
    this.myAccount.get().subscribe({ next: (a) => this.fillFromAccount(a), error: () => { } });

    // Nothing to check out: back to the shop. Opened directly (or refreshed), the cart is still loading: wait for it.
    if (this.cartService.itemCount() === 0) {
      await this.cartService.loadCartFromDb();
      if (this.cartService.itemCount() === 0 && !this.placed()) this.router.navigate(['/cart']);
    }
  }

  // The method's name in the page language
  methodName(m: IShopPaymentMethod): string {
    const ar = this.transloco.getActiveLang() === 'ar';
    return (ar ? (m.paymentMethodNameAr || m.paymentMethodNameEn) : (m.paymentMethodNameEn || m.paymentMethodNameAr)) ?? '';
  }

  // A field to show as wrong: touched (or the order tried) and not valid
  invalid(name: string): boolean {
    const c = this.checkoutForm.get(name);
    return !!c && c.touched && c.invalid;
  }

  imageOf(path: string): string {
    return this.catalog.imageUrl(path);
  }

  selectMethod(m: IShopPaymentMethod): void {
    if (m.isShopEnabled) this.checkoutForm.patchValue({ paymentMethodId: m.paymentMethodId });
  }

  private initCheckoutForm() {
    const user = this.userState.currentUser();
    // Cash on delivery when the shop offers it, else the first method offered
    const methods = this.paymentMethods().filter(m => m.isShopEnabled);
    const method = methods.find(m => m.isCashOnDelivery) ?? methods[0];

    this.checkoutForm = this.fb.group({
      fullName: [user?.fullName ?? '', [Validators.required, Validators.minLength(3)]],
      email: [user?.email ?? '', [Validators.required, Validators.email]],
      phoneNumber: ['', [Validators.required, Validators.pattern('^[0-9]{8,15}$')]],
      shippingAddress: ['', [Validators.required, Validators.minLength(10)]],
      city: ['', [Validators.required]],
      paymentMethodId: [method?.paymentMethodId ?? null, [Validators.required]]
    });
  }

  // The customer's details (My account, and where the last order went) fill the empty fields; what was typed stays.
  // The fields stay editable: the order saves the new phone and address on the customer again.
  private fillFromAccount(a: MyAccount): void {
    const phone = (a.phone ?? '').replace(/\D/g, '');
    const values: Record<string, string> = {
      fullName: a.customerName ?? '',
      email: a.accountEmail ?? '',
      phoneNumber: phone,
      shippingAddress: a.address ?? '',
      city: a.city ?? '',
    };
    let filled = false;
    for (const [name, value] of Object.entries(values)) {
      const c = this.checkoutForm.get(name);
      if (!c || !value || (c.value && c.dirty)) continue;
      if (c.value !== value) { c.setValue(value); filled = true; }
    }
    this.prefilled.set(filled || !!(phone || a.address || a.city));
  }

  private calculateDeliveryDate() {
    const deliveryDate = new Date();
    deliveryDate.setDate(deliveryDate.getDate() + 3); // 3-day estimation constraint
    // The day name in the shopper's language, then the date as dd-MM-yyyy (the system's date format)
    const weekday = deliveryDate.toLocaleDateString(this.transloco.getActiveLang() === 'ar' ? 'ar-u-nu-latn' : 'en-US', { weekday: 'long' });
    const pad = (n: number) => String(n).padStart(2, '0');
    this.estimatedDelivery.set(`${weekday} ${pad(deliveryDate.getDate())}-${pad(deliveryDate.getMonth() + 1)}-${deliveryDate.getFullYear()}`);
  }

  async onPlaceOrder() {
    // The methods may load after the form was made
    if (!this.checkoutForm.value.paymentMethodId) {
      const methods = this.paymentMethods().filter(m => m.isShopEnabled);
      const method = methods.find(m => m.isCashOnDelivery) ?? methods[0];
      if (method) this.checkoutForm.patchValue({ paymentMethodId: method.paymentMethodId });
    }

    if (this.checkoutForm.invalid) {
      this.checkoutForm.markAllAsTouched();
      return;
    }
    const m = this.member();
    if (this.pointsUsed() > 0 && m && this.pointsUsed() < m.minRedeem) {
      this.errorMessage.set(this.transloco.translate('shop.loyalty.minRedeem', { min: m.minRedeem }));
      return;
    }

    this.isSubmitting.set(true);
    this.errorMessage.set(null);
    const v = this.checkoutForm.value;

    try {
      const placed = await this.cartService.placeOrder({
        customerName: v.fullName,
        customerEmail: v.email,
        customerPhone: v.phoneNumber,
        shippingAddress: v.shippingAddress,
        city: v.city,
        paymentMethodId: v.paymentMethodId,
        usePoints: this.pointsUsed()
      });
      this.placedPointsValue.set(this.pointsValue());
      const method = this.paymentMethods().find(m => m.paymentMethodId === v.paymentMethodId);
      this.placedCashOnDelivery.set(method?.isCashOnDelivery ?? false);
      this.placedMethod.set(method ? (method.isCashOnDelivery ? this.transloco.translate('checkout.cashOnDelivery') : this.methodName(method)) : '');
      this.placedEmail.set(v.email);
      this.placedCity.set(v.city);
      window.scrollTo({ top: 0 });
      this.placed.set(placed);
    } catch (err: any) {
      console.error(err);
      // Out of stock, a product no longer sold, the shop closed... (400 with the reason)
      this.errorMessage.set(err.error?.message || this.transloco.translate('checkout.messages.failed'));
      // The cart may have changed on the server (e.g. a product removed)
      this.cartService.loadCartFromDb();
    } finally {
      this.isSubmitting.set(false);
    }
  }
}
