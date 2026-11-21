import { CartItem } from './cart-item';
import { ICustomer } from './customer';
import { OrderDto } from '../dto/order-dto';

// Restaurant POS (api/restaurant, MyBusinessRestaurant: SP_Restaurant.sql). The retail POS does not use any of it.

// 1 dine-in (at a table), 2 takeaway, 3 delivery
export type ServiceType = 1 | 2 | 3;

// How a sale takes a product out of stock: 0 the product itself (as in the retail POS), 1 the ingredients of its
// recipe (made to order), 2 nothing (service charge, tip, delivery fee)
export type StockMode = 0 | 1 | 2;

export interface RestaurantSettings {
  serviceChargePercent: number;
  serviceChargeProductId: number | null;
  serviceChargeDineInOnly: boolean;
  tipProductId: number | null;
  deliveryFeeProductId: number | null;
  deliveryFee: number;
  printKitchenTickets: boolean;
  serviceChargeName?: string | null;
  tipName?: string | null;
  deliveryFeeName?: string | null;
}

export interface RestaurantTable {
  tableId: number;
  locationId: number;
  locationName?: string | null;
  tableName: string;
  areaName: string | null;
  seats: number;
  sortOrder: number;
  isActive: boolean;
  isUsed?: boolean;
}

export interface RestaurantModifier {
  modifierId: number;          // 0 = a new option
  groupId: number;
  nameEn: string | null;
  nameAr: string | null;
  price: number;
  sortOrder: number;
  isActive: boolean;
}

// MinSelect 1 = a choice is required; MaxSelect 0 = as many as wanted
export interface RestaurantModifierGroup {
  groupId: number;
  nameEn: string | null;
  nameAr: string | null;
  minSelect: number;
  maxSelect: number;
  sortOrder: number;
  isActive: boolean;
  products?: number;
  modifiers: RestaurantModifier[];
}

export interface RestaurantMenuItem {
  productId: number;
  productCode?: string | null;
  productName?: string | null;
  categoryName?: string | null;
  isActive?: boolean;
  stockMode: StockMode;
  kitchenStation: string | null;
  sendToKitchen: boolean;
  hasRecipe?: boolean;
  groupIds: number[];
}

export interface RestaurantPosMenu {
  items: RestaurantMenuItem[];
  productGroups: { productId: number; groupId: number; sortOrder: number }[];
  groups: RestaurantModifierGroup[];
  settings: RestaurantSettings;
}

// An open check of the floor (api/restaurant/checks); cart only with one check
export interface RestaurantCheck {
  checkId: number;
  locationId: number;
  tableId: number | null;
  tableName: string | null;
  areaName: string | null;
  serviceType: ServiceType;
  guests: number | null;
  label: string | null;
  customerId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress?: string | null;
  itemCount: number;
  totalAmount: number;
  cart?: string | null;
  statusId?: number;           // 1 open, 2 paid, 3 voided
  orderId?: number | null;
  version: number;
  openedAt: string;
  updatedAt: string | null;
  openedByName: string | null;
  kitchenPending: number;      // tickets new or being prepared
  kitchenReady: number;        // tickets ready to serve
}

// One line sent to the kitchen (negative quantity: VOID)
export interface KitchenFireLine {
  productId: number | null;
  itemName: string;
  quantity: number;
  note: string | null;
  station: string | null;
}

export interface RestaurantCheckSave {
  checkId: number;
  version: number;
  locationId: number;
  tableId: number | null;
  serviceType: ServiceType;
  guests: number | null;
  label: string | null;
  customerId: number | null;
  customerName: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  itemCount: number;
  totalAmount: number;
  cart: string;
  fire: KitchenFireLine[];
}

export interface RestaurantTicketRef {
  ticketId: number;
  ticketNo: number;
  station: string | null;
}

export interface RestaurantCheckSaved {
  checkId: number;
  version: number;
  tickets: RestaurantTicketRef[];
}

export interface RestaurantCheckPay {
  version: number;
  order: OrderDto;
  lineNotes: (string | null)[];
}

export interface KitchenTicketLine {
  ticketLineId: number;
  ticketId: number;
  serialNumber: number;
  productId: number | null;
  itemName: string;
  quantity: number;
  note: string | null;
}

// Status 1 new, 2 preparing, 3 ready, 4 served
export interface KitchenTicket {
  ticketId: number;
  checkId: number;
  locationId: number;
  ticketNo: number;
  station: string | null;
  serviceType: ServiceType;
  tableName: string | null;
  checkLabel: string | null;
  guests: number | null;
  statusId: number;
  isVoid: boolean;
  createdAt: string;
  startedAt: string | null;
  readyAt: string | null;
  servedAt: string | null;
  createdByName: string | null;
  lines: KitchenTicketLine[];
}

// ---- The cart of a check (kept as JSON on the check) ----

export interface ChosenModifier {
  modifierId: number;
  groupId: number;
  name: string;
  price: number;
}

// A line of a check: a dish with its options and note. price = the unit price with the options; basePrice without.
// sentQty: how much of it the kitchen already has (the rest is sent with the next save).
// kind: a line the POS adds itself (service charge, delivery fee) or the tip; such lines are not sent to the kitchen.
export interface RestaurantCartItem extends CartItem {
  lineId: string;
  basePrice: number;
  baseRegularPrice?: number | null;
  modifiers: ChosenModifier[];
  note: string | null;
  sentQty: number;
  station: string | null;
  sendToKitchen: boolean;
  stockMode: StockMode;
  kind?: 'service' | 'delivery' | 'tip' | null;
}

export interface RestaurantCart {
  items: RestaurantCartItem[];
  customer: ICustomer | null;
  orderDiscountPercent?: number | null;
  orderDiscountAmount?: number | null;
  tip?: number | null;
}
