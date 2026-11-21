// The tax of a sale, worked out exactly as the server does (Scripts/CreateTables_Tax.sql):
//   line net = ROUND(quantity x price, 3) - line discount; the document discount is shared over the lines it
//   comes off in proportion to their net, ROUND(.., 3) each, the last of them takes the rest;
//   tax = ROUND(base x rate / (100 + rate), 3) when prices include the tax, else ROUND(base x rate / 100, 3).

export interface TaxLineInput {
  net: number;            // the line after its own discount
  rate: number;           // percent; 0 while taxes are off
  shareable: boolean;     // the document discount comes off it (POS: not at a special price)
}

// SQL ROUND (half away from zero) to 3 places
export function sqlRound3(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return sign * Math.round(Math.abs(value) * 1000 + 1e-7) / 1000;
}

// The tax of each line (0 for every line while taxes are off)
export function lineTaxes(lines: TaxLineInput[], documentDiscount: number, pricesInclude: boolean, enabled: boolean): number[] {
  if (!enabled) return lines.map(() => 0);
  const base = lines.reduce((sum, l) => sum + (l.shareable ? l.net : 0), 0);
  let last = -1;
  lines.forEach((l, i) => { if (l.shareable) last = i; });
  const shares = lines.map(l => !l.shareable || base === 0 ? 0 : sqlRound3(documentDiscount * l.net / base));
  if (base > 0 && last >= 0) {
    shares[last] = sqlRound3(documentDiscount - shares.reduce((sum, s, i) => i === last ? sum : sum + s, 0));
  }
  return lines.map((l, i) => {
    const after = l.net - shares[i];
    return sqlRound3(pricesInclude ? after * l.rate / (100 + l.rate) : after * l.rate / 100);
  });
}
