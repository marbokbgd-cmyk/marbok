import {identity,detailsFor} from "./variant.mjs";
export const dateKey = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade" }).format(d);
export const money = (n) =>
  new Intl.NumberFormat("sr-Latn-RS", {
    style: "currency",
    currency: "RSD",
  }).format(n);
export function number(v) {
  if (typeof v === "number") return v;
  const s = String(v ?? "")
    .replace(/\s|rsd/gi, "")
    .replace(/\.(?=\d{3}(?:\D|$))/g, "")
    .replace(",", ".");
  return s ? Number(s) : NaN;
}
export const clean = (v) =>
  String(v ?? "")
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
function near(a, b) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}
export function findProducts(list, q) {
  const term = clean(q);
  if (!term) return list;
  const exact = list.filter(
    (p) => p.productKey === term || String(p.barcode || "") === term,
  );
  if (exact.length) return exact;
  const words = term.split(/\s+/);
  const ranked = [];
  for (const p of list) {
    const field = clean(
      [p.productKey, p.barcode, p.brand, p.name, p.section].join(" "),
    );
    const score = words.every((w) => field.includes(w))
      ? 1
      : words.every(
            (w) =>
              field.includes(w) ||
              (!/\d/.test(w) && field.split(/\s+/).some((x) => near(w, x))),
          )
        ? 2
        : 0;
    if (score) ranked.push({ p, score });
  }
  return ranked.sort((a, b) => a.score - b.score).map((x) => x.p);
}
export function catalog(categories, specs = []) {
  const info = new Map(specs.map((x) => [x.key, x]));
  const list = new Map();
  for (const c of categories || [])
    for (const group of c?.categoryProducts || [])
      for (const p of group?.contentArea || []) {
        if (!p?.productKey) continue;
        const m = detailsFor(info,p);
        list.set(identity(p), {
          ...p,
          section: group.title,
          brand: m?.brand || p.brandName || "",
          barcode: m?.barcode || p.barcode || p.ean || "",
          stock: m?.stock,
          restocked: m?.restocked,
        });
      }
  return [...list.values()];
}
export function combine(cart, items) {
  const merged = new Map();
  for (const p of [...cart, ...items]) {
    const quantity =
      Number(p.quantity) + (merged.get(identity(p))?.quantity || 0);
    if (
      !p.productKey ||
      !Number.isInteger(quantity) ||
      quantity <= 0 ||
      quantity > 10000
    )
      throw Error("Proverite šifru i količinu (1–10.000).");
    merged.set(identity(p), { ...p, quantity });
  }
  if (merged.size > 100)
    throw Error("Najviše 100 različitih artikala po porudžbini.");
  return [...merged.values()];
}
export const defaults = () => ({ rules: [], specs: [], groups: [] });
export const states = [
  "Primljeno",
  "U pripremi",
  "Spremno",
  "Otpremljeno",
  "Isporučeno",
];
export function validConfig(x) {
  if (
    !x ||
    !["specs", "groups", "rules"].every((k) => Array.isArray(x[k])) ||
    JSON.stringify(x).length > 550000
  )
    return false;
  const str = (v) => typeof v === "string" && v.length <= 200;
  const validDate = (d) =>
    d === "" ||
    (/^\d{4}-\d\d-\d\d$/.test(d) &&
      Number.isFinite(Date.parse(d)) &&
      new Date(d).toISOString().slice(0, 10) === d);
  const unique = (list, key) =>
    list.length === new Set(list.map((x) => x[key])).size;
  return (
    unique(x.specs, "key") &&
    unique(x.groups, "target") &&
    x.groups.every((g) => str(g.target) && g.target && str(g.name) && g.name) &&
    x.rules.every(
      (r) =>
        str(r.target) &&
        /^(store|user|group):.+/.test(r.target) &&
        str(r.key) &&
        ["price", "percent"].includes(r.kind) &&
        Number.isInteger(r.min) &&
        r.min >= 1 &&
        r.min <= 10000 &&
        Number.isFinite(r.amount) &&
        r.amount > 0 &&
        (r.kind === "percent" ? r.amount < 100 : !!r.key && r.amount >= 0.01) &&
        validDate(r.from) &&
        validDate(r.to) &&
        (!r.from || !r.to || r.from <= r.to),
    ) &&
    x.specs.every(
      (s) =>
        str(s.key) &&
        s.key &&
        ["brand", "barcode", "place"].every((k) => str(s[k])) &&
        ["kg", "units", "length", "width", "height", "cost", "stock"].every(
          (k) =>
            s[k] == null ||
            (Number.isFinite(s[k]) &&
              s[k] >= (["stock", "cost"].includes(k) ? 0 : 0.001)),
        ) &&
        (s.units == null || Number.isInteger(s.units)) &&
        (!s.restocked || validDate(s.restocked)),
    )
  );
}
export function terms(config, target, today = dateKey()) {
  if (!target) return [];
  const group = config.groups.find((g) => g.target === target)?.name;
  return config.rules
    .filter(
      (r) =>
        (r.target === target || (group && r.target === "group:" + group)) &&
        (!r.from || r.from <= today) &&
        (!r.to || r.to >= today),
    )
    .map(({ key, amount, min, kind }) => ({ key, amount, min, kind }));
}
export function unit(base, key, qty, rules) {
  const value = number(base);
  let best = value;
  for (const r of rules)
    if ((!r.key || r.key === key) && qty >= r.min) {
      const price =
        r.kind === "price" ? r.amount : value * (1 - r.amount / 100);
      best = Math.min(
        best,
        Math.max(0.01, Math.round((price + Number.EPSILON) * 100) / 100),
      );
    }
  return best;
}
export function picking(items, specs, height) {
  const lookup = new Map(specs.map((s) => [s.key, s]));
  let kg = 0,
    boxes = 0,
    volume = 0;
  const lines = items
    .map((i) => {
      const s = detailsFor(lookup,i) || {};
      const cases = s.units ? Math.ceil(i.quantity / s.units) : NaN;
      boxes += cases;
      kg += cases * (s.kg || NaN);
      volume +=
        cases * (s.length || NaN) * (s.width || NaN) * (s.height || NaN);
      return {
        ...i,
        place: s.place || "Bez lokacije",
        cases,
        barcode: s.barcode,
      };
    })
    .sort((a, b) => a.place.localeCompare(b.place, "sr", { numeric: true }));
  return {
    lines,
    boxes,
    kg,
    pallets: height > 0 ? Math.ceil(volume / (120 * 80 * height)) : NaN,
  };
}
