export interface IItem {
    itemId: number;
    itemCode: string;
    itemNameEn: string;
    itemNameAr: string;
    unitId?: number;   // default/base unit for this item, if your item master carries one
    itemCost?: number;  // default cost, used to prefill a new detail row
    itemSell?: number;  // default sell price, used to prefill a new detail row
}
