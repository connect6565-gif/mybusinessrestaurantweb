import { AllocationMethod, LandedCostLine } from '../interfaces/landed-cost';

// How a landed cost's charges are spread over the receiving lines - the same rules as SP_LandedCostSave, so the page
// shows what saving will store:
//   VALUE by the line's local net cost, QTY by its base quantity, EQUAL the same for every line, MANUAL as typed;
//   a charge whose lines weigh nothing is spread equally; 3 decimals, the rounding difference on the heaviest line.

export interface SpreadCharge {
  chargeLineNo: number;
  amount: number;                         // local
  method: AllocationMethod;
}

export const round3 = (x: number) => Math.round((x + Number.EPSILON) * 1000) / 1000;

export const lineKey = (receivingId: number, serialNumber: number) => `${receivingId}|${serialNumber}`;

// chargeLineNo -> line key -> amount. manual: chargeLineNo -> line key -> typed amount
export function spreadCharges(lines: LandedCostLine[], charges: SpreadCharge[],
                              manual: Map<number, Map<string, number>>): Map<number, Map<string, number>> {
  const result = new Map<number, Map<string, number>>();
  for (const c of charges) {
    const shares = new Map<string, number>();
    result.set(c.chargeLineNo, shares);
    if (c.method === 'MANUAL') {
      const typed = manual.get(c.chargeLineNo);
      for (const l of lines) shares.set(lineKey(l.receivingId, l.serialNumber), round3(typed?.get(lineKey(l.receivingId, l.serialNumber)) ?? 0));
      continue;
    }
    let weights = lines.map(l => Math.max(0, c.method === 'VALUE' ? l.lineValue : c.method === 'QTY' ? l.baseQty : 1));
    let total = weights.reduce((s, w) => s + w, 0);
    if (total <= 0) {
      weights = lines.map(() => 1);
      total = lines.length;
    }
    if (!total) continue;
    let sum = 0;
    let heaviest = 0;
    lines.forEach((l, i) => {
      const amount = round3(c.amount * weights[i] / total);
      shares.set(lineKey(l.receivingId, l.serialNumber), amount);
      sum += amount;
      // as SQL: the heaviest, then the lowest receiving id and line number
      const h = lines[heaviest];
      if (weights[i] > weights[heaviest]
        || (weights[i] === weights[heaviest] && (l.receivingId < h.receivingId || (l.receivingId === h.receivingId && l.serialNumber < h.serialNumber))))
        heaviest = i;
    });
    const diff = round3(c.amount - sum);
    if (diff !== 0 && lines.length) {
      const k = lineKey(lines[heaviest].receivingId, lines[heaviest].serialNumber);
      shares.set(k, round3((shares.get(k) ?? 0) + diff));
    }
  }
  return result;
}
