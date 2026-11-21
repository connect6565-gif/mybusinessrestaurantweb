import { computed, inject, Injectable, signal } from '@angular/core';
import { environment } from '../../environments/environment';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ICartItem } from '../../../shared/interfaces/icart-item';
import { IOrderPayload, IOrderPlaced, IShopCheckoutInfo } from '../../../shared/interfaces/iorder-payload';

@Injectable({
  providedIn: 'root',
})
export class Cartservice {

  private readonly httpClient = inject(HttpClient);
  private baseUrl = environment.baseUrl + '/api';
  private cartItems = signal<ICartItem[]>([]);
  items = this.cartItems.asReadonly();

  itemCount = computed(() =>
    this.cartItems().reduce((acc, item) => acc + item.quantity, 0)
  );

  subtotal = computed(() =>
    this.cartItems().reduce((acc, item) => acc + (item.price * item.quantity), 0)
  );

  // Bought below the normal price (special prices): what the customer saves
  saved = computed(() =>
    this.cartItems().reduce((acc, item) => acc + Math.max(0, ((item.regularPrice ?? item.price) - item.price) * item.quantity), 0)
  );

  // The shop's shipping rule and payment methods (Settings in the back office). The API works out
  // the real shipping and total when the order is placed; this is what the cart shows until then.
  private checkoutInfo = signal<IShopCheckoutInfo | null>(null);
  info = this.checkoutInfo.asReadonly();

  shippingFee = computed(() => {
    const info = this.checkoutInfo();
    if (!info || this.itemCount() === 0) return 0;
    return info.freeShippingFrom > 0 && this.subtotal() >= info.freeShippingFrom ? 0 : info.shippingFee;
  });

  // What is still missing for free shipping (0 when it is already free or never free)
  amountToFreeShipping = computed(() => {
    const info = this.checkoutInfo();
    if (!info || info.freeShippingFrom <= 0 || this.shippingFee() === 0) return 0;
    return Math.max(0, info.freeShippingFrom - this.subtotal());
  });

  total = computed(() => this.subtotal() + this.shippingFee());

  constructor() {
    // Automatically load the user's saved database cart when the service initializes
    this.loadCartFromDb();
    this.loadCheckoutInfo();
  }

  async loadCheckoutInfo() {
    try {
      this.checkoutInfo.set(await firstValueFrom(this.httpClient.get<IShopCheckoutInfo>(`${this.baseUrl}/settings/shop-checkout`)));
    } catch (error) {
      console.error('Failed to load the shop checkout settings:', error);
    }
  }

  // 1. Fetch from Database
  async loadCartFromDb() {
    try {
      const items = await firstValueFrom(this.httpClient.get<ICartItem[]>(`${this.baseUrl}/cart`));
      this.cartItems.set(items);
    } catch (error) {
      console.error('Failed to load cart database state:', error);
    }
  }

  async updateQuantity(productId: number, quantity: number) {
    // Optimistic UI Update: Change frontend state instantly for lightning-fast responsiveness
    const previousItems = this.cartItems();

    if (quantity <= 0) {
      this.cartItems.update(items => items.filter(item => item.id !== productId));
    } else {
      this.cartItems.update(items =>
        items.map(item => item.id === productId ? { ...item, quantity } : item)
      );
    }

    try {
      // Sync with Backend API
      await firstValueFrom(this.httpClient.post(`${this.baseUrl}/cart`, { productId, quantity }));
    } catch (error) {
      console.error('Failed to sync cart item update:', error);
      this.cartItems.set(previousItems); // Rollback frontend state if API network call fails
    }
  }

  // 3. Add Brand New Product to Cart
  async addToCart(product: Omit<ICartItem, 'quantity'>) {
    const existingItem = this.cartItems().find(item => item.id === product.id);
    const newQuantity = existingItem ? existingItem.quantity + 1 : 1;

    // Optimistic UI Update
    this.cartItems.update(currentItems => {
      if (existingItem) {
        return currentItems.map(item =>
          item.id === product.id ? { ...item, quantity: newQuantity } : item
        );
      }
      return [...currentItems, { ...product, quantity: 1 }];
    });

    try {
      await firstValueFrom(this.httpClient.post(`${this.baseUrl}/cart`, { productId: product.id, quantity: newQuantity }));
    } catch (error) {
      console.error('Failed to add item to database cart:', error);
      this.loadCartFromDb(); // Re-sync state from server on failure
    }
  }

  // 4. Remove Item Entirely
  async removeFromCart(productId: number) {
    await this.updateQuantity(productId, 0);
  }

  // 5. Empty Entire Cart
  async clearCart() {
    this.cartItems.set([]);
    try {
      await firstValueFrom(this.httpClient.delete(`${this.baseUrl}/cart`));
    } catch (error) {
      console.error('Failed to clear database cart session:', error);
      this.loadCartFromDb();
    }
  }

  // Places the order from the saved cart; the API empties the cart, so the local copy is cleared too
  async placeOrder(payload: IOrderPayload): Promise<IOrderPlaced> {
    const placed = await firstValueFrom(this.httpClient.post<IOrderPlaced>(`${this.baseUrl}/orders/checkout`, payload));
    this.cartItems.set([]);
    return placed;
  }

}
