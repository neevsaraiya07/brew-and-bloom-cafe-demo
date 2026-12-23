/** Price rules shared by the browser (live preview) and the server (authoritative). Amounts are paise. */
export type Option = { id: number; group: string; name: string; price: number; multi: boolean; isDefault: boolean; allergen: string };

export function groupOptions<T extends Option>(options: T[]) {
  const groups = new Map<string, T[]>();
  for (const o of options) groups.set(o.group, [...(groups.get(o.group) ?? []), o]);
  return [...groups.entries()].map(([name, items]) => ({ name, multi: items[0]!.multi, items }));
}

/** Fills defaults for single-choice groups and rejects unknown or conflicting selections. */
export function resolveOptions<T extends Option>(options: T[], selected: number[]): T[] {
  const ids = new Set(selected);
  for (const id of ids) if (!options.some((o) => o.id === id)) throw new Error('That customisation is no longer available');
  const chosen: T[] = [];
  for (const group of groupOptions(options)) {
    const picked = group.items.filter((o) => ids.has(o.id));
    if (group.multi) chosen.push(...picked);
    else {
      if (picked.length > 1) throw new Error(`Choose only one ${group.name}`);
      chosen.push(picked[0] ?? group.items.find((o) => o.isDefault) ?? group.items[0]!);
    }
  }
  return chosen;
}

export const unitPrice = (base: number, chosen: Option[]) => chosen.reduce((sum, o) => sum + o.price, base);

export type Coupon = { kind: 'percent' | 'flat'; value: number; minSubtotal: number; maxDiscount: number | null };

export function couponDiscount(coupon: Coupon, subtotal: number) {
  if (subtotal < coupon.minSubtotal) return 0;
  const raw = coupon.kind === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  return Math.min(raw, coupon.maxDiscount ?? raw, subtotal);
}

export function totals(subtotal: number, discount: number, rewardValue: number, taxPercent: number) {
  const rewardDiscount = Math.min(rewardValue, subtotal - discount);
  const taxable = subtotal - discount - rewardDiscount;
  const tax = Math.round((taxable * taxPercent) / 100);
  return { subtotal, discount, rewardDiscount, tax, total: taxable + tax };
}

export const rupees = (paise: number) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
