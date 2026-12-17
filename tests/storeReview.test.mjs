import test from "node:test";
import assert from "node:assert/strict";
import { legacyPib, summarize } from "../server/storeReview.mjs";

const store = { _id: "s", name: "Market", pib: "123456789" };
const now = new Date("2026-12-17T09:00:00Z");
function order(age, key = "A", value = "12.50 rsd") {
    return { storeId: "s", totalPrice: value, createdAt: new Date(+now - age * 86400000).toISOString(),
        items: [{ productKey: key, name: "Artikal" }] };
}
test("Separate 30-day windows and comparable averages", () => {
    const r = summarize([order(0), order(29), order(30), order(59), order(60)], store, now);
    assert.deepEqual([r.current, r.previous, r.average, r.count, r.change, r.distinct], [25,25,12.5,2,0,1]);
    assert.equal(r.missed.length, 0);
});
test("Belgrade local midnight and zero prior amount", () => {
    const r = summarize([{ ...order(1), createdAt: "2026-12-16T23:01:00Z" }], store, now);
    assert.equal(r.recent[0].age, 0);
    assert.equal(r.change, null);
});
test("Only repeated purchases in separate orders can trigger replenishment", () => {
    const single = order(45, "B");
    single.items.push(single.items[0]);
    const r = summarize([order(30), single, order(55)], store, now);
    assert.deepEqual(r.missed.map(p => [p.key, p.age]), [["A",30]]);
    assert.equal(r.average, null);
    assert.equal(r.change, -100);
});
test("Legacy association requires unique valid PIB and matching name", () => {
    assert.equal(legacyPib(store,[store]), store.pib);
    assert.equal(legacyPib(store,[store,{ ...store, _id: "other" }]), null);
    assert.equal(legacyPib({ pib: "" },[{ pib: "" }]), null);
    const old = { ...order(1), storeId: null, customerName: store.name, pib: store.pib };
    const r = summarize([old, { ...old, customerName: "Other" }, { ...old, storeId: "other" }], store, now);
    assert.equal(r.count, 1);
    assert.equal(r.legacy, 1);
});
test("Malformed and future entries do not become sales", () => {
    const r = summarize([order(-1), order(0,"B",""), order(0,"C","NaN"), {...order(0),items:[]}], store, now);
    assert.equal(r.excluded, 4);
    assert.equal(r.recent.length, 0);
});
