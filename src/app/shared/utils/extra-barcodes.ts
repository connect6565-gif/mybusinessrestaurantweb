// More barcodes of a product unit (Products > a unit's extra barcodes). The unit's own barcode stays its default.
//   product lists:   extraBarcodes = "extra>unit barcode,extra>unit barcode"  (every unit of the product)
//   a unit / catalog: extraBarcodes = "a,b,c"                                (that unit)

// The extra barcodes of a unit ("a,b,c") as a list
export function splitBarcodes(value: string | null | undefined): string[] {
  return (value ?? '').split(',').map(s => s.split('>')[0].trim()).filter(s => s.length > 0);
}

// Whether a code is one of the extra barcodes (either form)
export function hasExtraBarcode(value: string | null | undefined, code: string): boolean {
  const c = code.trim().toLowerCase();
  return !!c && splitBarcodes(value).some(b => b.toLowerCase() === c);
}

// The unit barcode an extra barcode stands for, from a product list's "extra>unit barcode,..." (null: none)
export function unitBarcodeOfExtra(value: string | null | undefined, code: string): string | null {
  const c = code.trim().toLowerCase();
  for (const pair of (value ?? '').split(',')) {
    const [extra, unit] = pair.split('>');
    if ((extra ?? '').trim().toLowerCase() === c && unit) return unit.trim();
  }
  return null;
}
