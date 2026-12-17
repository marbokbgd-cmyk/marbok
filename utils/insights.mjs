import {identity,resolveVariant} from "./variant.mjs";
import { dateKey, number } from "./portal.mjs";
export function insights(orders, products, specs, period, now = new Date()) {
  const today = dateKey(now),
    year = today.slice(0, 4),
    month = today.slice(0, 7);
  const start =
    period === "Dan"
      ? today
      : period === "Mesec"
        ? month + "-01"
        : year + "-01-01";
  const previous = (d) => String(Number(year) - 1) + d.slice(4);
  let total = 0,
    last = 0,
    count = 0,
    invalid = 0;
  const items = new Map(),
    reps = new Map(),
    users = new Map(),
    buyers = new Map(),
    brands = new Map();
  const catalog = new Map(products.map((p) => [identity(p), p]));
  const info = new Map(specs.map((p) => [p.key, p]));
  for (const p of products)
    items.set(identity(p), {
      id: identity(p),
      key: p.productKey,
      name: p.name,
      qty: 0,
      value: 0,
    });
  for (const o of orders) {
    const value = number(o.totalPrice);
    if (
      !o.createdAt ||
      !Number.isFinite(Date.parse(o.createdAt)) ||
      !Number.isFinite(value) ||
      value < 0
    ) {
      invalid++;
      continue;
    }
    const d = dateKey(new Date(o.createdAt));
    if (d > today) continue;
    if (d >= previous(start) && d <= previous(today)) last += value;
    const id = o.storeId || o.firebaseUid || o._id;
    if (!buyers.has(id) || buyers.get(id).date < d)
      buyers.set(id, {
        name: o.customerName,
        date: d,
        days: (Date.parse(today) - Date.parse(d)) / 86400000,
      });
    if (d < start) continue;
    count++;
    total += value;
    if (o.salesRep) reps.set(o.salesRep, (reps.get(o.salesRep) || 0) + value);
    const who = o.firebaseUid || "Bez naloga";
    users.set(who, (users.get(who) || 0) + value);
    for (const row of o.items || []) {
      const key = row?.productKey,
        q = Number(row?.quantity),
        price = number(row?.price);
      if (!key || !(q > 0) || !Number.isFinite(price)) {
        invalid++;
        continue;
      }
      const id=identity(resolveVariant(products,row)||row);
      const item = items.get(id) || { id,key, name: row.name, qty: 0, value: 0 };
      item.qty += q;
      item.value += q * price;
      items.set(id, item);
    }
  }
  const ranking = [...items.values()].sort((a, b) => b.qty - a.qty);
  for (const p of ranking) {
    const m = info.get(p.id) ?? info.get(p.key);
    p.profit = m?.cost != null ? p.value - p.qty * m.cost : null;
    p.need = m?.stock != null ? Math.max(0, p.qty - m.stock) : null;
    if (!p.qty) continue;
    const name = m?.brand || catalog.get(p.id)?.brand || "Bez brenda";
    const b = brands.get(name) || { name, value: 0, profit: 0 };
    b.value += p.value;
    b.profit =
      b.profit == null || p.profit == null ? null : b.profit + p.profit;
    brands.set(name, b);
  }
  return {
    reps: [...reps],
    total,
    last,
    invalid,
    count,
    ranking,
    brands: [...brands.values()].sort((a, b) => b.value - a.value),
    users: [...users].sort((a, b) => b[1] - a[1]),
    inactive: [...buyers.values()]
      .filter((b) => b.days >= 30)
      .sort((a, b) => b.days - a.days),
  };
}
