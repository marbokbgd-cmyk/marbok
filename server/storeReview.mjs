import {identity} from "../utils/variant.mjs";
const calendar = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Belgrade" });
const day = date => Date.parse(calendar.format(date)) / 86400000;

export function legacyPib(store, stores) {
    const pib = String(store.pib ?? "").trim();
    return /^\d{9}$/.test(pib) && stores.filter(s => String(s.pib ?? "").trim() === pib).length === 1
        ? pib : null;
}

export function summarize(orders, store, now = new Date()) {
    const today = day(now);
    const products = new Map();
    let current = 0, previous = 0, count = 0, excluded = 0, legacy = 0;
    const recent = [];
    for (const order of orders) {
        // Input is newest first, already restricted to the signed-in owner.
        if (order.storeId !== store._id && (order.storeId != null ||
            !store.name || order.customerName !== store.name || !store.pib ||
            String(order.pib).trim() !== String(store.pib).trim())) continue;
        const date = new Date(order.createdAt);
        const amount = Number(String(order.totalPrice ?? "").replace(/\s*rsd$/i, "").trim().replace(",", ".") || NaN);
        if (!order.createdAt || !Number.isFinite(+date) || date > now ||
            !Number.isFinite(amount) || amount < 0 || !Array.isArray(order.items) || !order.items.length) {
            excluded++;
            continue;
        }
        const age = today - day(date);
        if (!order.storeId) legacy++;
        const cents = Math.round(amount * 100);
        if (age < 30) {
            current += cents;
            count++;
        } else if (age < 60) previous += cents;
        if (recent.length < 5) recent.push({ date: calendar.format(date), age, amount: cents / 100, lines: order.items.length });
        const seen = new Set();
        for (const item of order.items) {
            if (!item?.productKey) continue;
            const key = identity(item);
            if (!key || seen.has(key)) continue;
            seen.add(key);
            if (!products.has(key)) products.set(key, { key:item.productKey, id:key, name: item.name || item.productKey, age, times: 0 });
            products.get(key).times++;
        }
    }
    const list = [...products.values()];
    return {
        current: current / 100, previous: previous / 100, count, recent, excluded, legacy,
        average: count ? current / count / 100 : null,
        change: previous ? (current - previous) * 100 / previous : null,
        distinct: list.filter(p => p.age < 30).length,
        missed: list.filter(p => p.age >= 30 && p.times >= 2)
            .sort((a,b) => b.times - a.times || a.age - b.age)
    };
}
