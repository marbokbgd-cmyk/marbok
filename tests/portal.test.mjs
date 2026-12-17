import test from "node:test";
import assert from "node:assert/strict";
import {
  catalog,
  combine,
  findProducts,
  unit,
  terms,
  defaults,
  picking,
  validConfig,
} from "../utils/portal.mjs";
import { decode } from "../utils/ean.mjs";
import { insights } from "../utils/insights.mjs";
const item = {
  productKey: "A",
  name: "Čokolada",
  quantity: 2,
  price: "120,00",
};
test("Search across categories, deduplication, barcode, brand, transposition", () => {
  const list = catalog(
    [{ categoryProducts: [{ contentArea: [item, null, item] }] }],
    [{ key: "A", brand: "Tayas", barcode: "001234" }],
  );
  for (const q of ["cokolada", "tayas", "001234", "A", "cokloada"])
    assert.equal(findProducts(list, q).length, 1);
  assert.equal(findProducts(list, "009234").length, 0);
});
test("Cart merges distinct lines without duplicating or overwriting quantity", () => {
  assert.equal(combine([item], [item])[0].quantity, 4);
  assert.throws(() => combine([item], [{ ...item, quantity: 10000 }]));
});
test("Quantity, expiry, group and best non-stacking price", () => {
  const rule = {
    target: "user:1",
    key: "A",
    amount: 10,
    min: 2,
    from: "",
    to: "2026-12-17",
    kind: "percent",
  };
  const config = {
    ...defaults(),
    groups: [{ target: "user:1", name: "VP" }],
    rules: [rule, { ...rule, target: "group:VP", amount: 95, kind: "price" }],
  };
  assert.ok(validConfig(config));
  const rules = terms(config, "user:1", "2026-12-17");
  assert.equal(unit("120,00", "A", 2, rules), 95);
  assert.equal(unit(120, "A", 1, rules), 120);
  assert.equal(unit("1.200,50 RSD", "B", 2, rules), 1200.5);
  assert.equal(terms(config, "user:2", "2026-12-17").length, 0);
  assert.equal(terms(config, "user:1", "2026-12-18").length, 0);
  assert.equal(
    validConfig({ ...config, rules: [{ ...rule, amount: 100 }] }),
    false,
  );
});
test("Full cases, missing measurements, pallet volume", () => {
  const r = picking(
    [item],
    [{ key: "A", units: 1, kg: 5, length: 120, width: 80, height: 100 }],
    150,
  );
  assert.deepEqual([r.boxes, r.kg, r.pallets], [2, 10, 2]);
  assert.ok(Number.isNaN(picking([item], [], 150).kg));
});
test("Calendar periods, comparable prior year, input costs, rep and low stock", () => {
  const order = {
    totalPrice: "240 rsd",
    items: [item],
    salesRep: "NB",
    createdAt: "2026-12-16T23:30:00Z",
  };
  const r = insights(
    [order, { ...order, createdAt: "2025-12-17" }],
    [item],
    [{ key: "A", cost: 90, stock: 1 }],
    "Dan",
    new Date("2026-12-17T12:00:00Z"),
  );
  assert.deepEqual(
    [r.total, r.last, r.ranking[0].profit, r.ranking[0].need, r.reps[0][1]],
    [240, 240, 60, 1, 240],
  );
});
test("EAN8 scan in both orientations and checksum", () => {
  const row = (last) =>
    [
      12,
      1,
      1,
      1,
      ..."2221212214111132".split("").map(Number),
      1,
      1,
      1,
      1,
      1,
      ..."123111141312".split("").map(Number),
      ...last,
      1,
      1,
      1,
      12,
    ].flatMap((n, i) => Array(n * 3).fill(i % 2 ? 0 : 255));
  assert.equal(decode(row([3, 2, 1, 1])), "12345670");
  assert.equal(decode(row([3, 2, 1, 1]).reverse()), "12345670");
  assert.equal(decode(row([1, 2, 1, 3])), undefined);
});
