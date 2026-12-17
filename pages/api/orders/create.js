import {defaults,terms,unit} from "@/utils/portal.mjs";
import { IS_COMMERCIAL_SITE } from "@/config/site";
import crypto from "crypto";
import { requirePortalUser } from "@/server/requirePortalUser";
import { createClient } from "next-sanity";
import clientConfig from "@/sanity/config/client-config";
import { getCategories } from "@/sanity/sanity-utils";

function priceNumber(value) {
    const normalized = String(value).replace(/\s|rsd/gi, "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".");
    return Number(normalized);
}

export default async function handler(req, res) {
    if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).end(); }
    const owner = await requirePortalUser(req, res);
    if (!owner) return;
    const data = req.body || {};
    const items = Array.isArray(data.items) ? data.items : [];
    if (!items.length || items.length > 100 || items.some(item => typeof item.productKey !== "string" || !item.productKey || !Number.isInteger(Number(item.quantity)) || Number(item.quantity) < 1 || Number(item.quantity) > 10000)) {
        return res.status(400).json({ error: "Neispravni proizvodi." });
    }
    try {
        if (!process.env.SANITY_API_TOKEN) throw new Error("Missing Sanity token");
        const client = createClient({ ...clientConfig, token: process.env.SANITY_API_TOKEN, useCdn: false });
        let storeId;
        if (IS_COMMERCIAL_SITE && data.storeId) {
            storeId = await client.fetch(
                `*[_type == "store" && _id == $id && !(_id in path("drafts.**"))][0]._id`,
                { id: data.storeId }
            );
            if (!storeId) return res.status(400).json({ error: "Ponovo izaberite prodavnicu." });
        }
        const keys = [...new Set(items.map(item => item.productKey))];
        if (keys.length !== items.length) return res.status(400).json({ error: "Proizvod je ponovljen." });
        const products = await client.fetch(`*[_type == "productInfo" && productKey in $keys]{productKey,name,price}`, { keys });
        const categories = await getCategories();
        const commercialPrices = new Map(categories.flatMap(category =>
            (category.categoryProducts || []).flatMap(section =>
                (section.contentArea || []).map(product => [product.productKey, product.price])
            )
        ));
        const map = new Map(products.map(product => [product.productKey, product]));
        if (map.size !== items.length) return res.status(400).json({ error: "Proizvod nije pronađen." });
        const settings = await client.getDocument("portal.settings");
        const config = settings ? JSON.parse(settings.value) : defaults();
        const target = IS_COMMERCIAL_SITE ? (storeId ? "store:"+storeId : "") : "user:"+owner.localId;
        const rules = terms(config,target);
        const safeItems = items.map(item => {
            const product = map.get(item.productKey);
            const base = commercialPrices.get(item.productKey) ?? product.price;
            const price = String(unit(base,item.productKey,item.quantity,rules));
            if (!Number.isFinite(priceNumber(price))) throw new Error("Invalid price");
            return { _key: crypto.randomBytes(12).toString("hex"), name: product.name, productKey: item.productKey, price, quantity: Number(item.quantity) };
        });
        if (safeItems.some((p,i)=>priceNumber(p.price)!==priceNumber(items[i].price) ||
            config.specs.some(s=>s.key===p.productKey && s.stock===0))) {
            return res.status(409).json({error:"Proverite cenu i dostupnost."});
        }
        const orderNumber = `ORD-${Date.now()}${crypto.randomInt(100000,999999)}`;
        const order = await client.create({ _type: "order", orderNumber, firebaseUid: owner.localId,
            ...(storeId ? { storeId } : {}),
            customerName: String(data.firstName || "").slice(0,120), email: String(data.email || "").slice(0,180),
            phone: String(data.phone || "").slice(0,50), message: String(data.message || "").slice(0,2000),
            pib: String(data.pib || "").slice(0,20), pass: String(data.pass || "").slice(0,50),
            ...(IS_COMMERCIAL_SITE && data.salesRep ? {salesRep:String(data.salesRep).trim().slice(0,60)} : {}),
            portal: IS_COMMERCIAL_SITE ? "commercial" : "b2b",
            items: safeItems, totalPrice: `${safeItems.reduce((sum,item) => sum + Math.round(priceNumber(item.price)*100) * item.quantity,0)/100} rsd`, createdAt: new Date().toISOString() });
        return res.status(201).json({ order });
    } catch (error) { console.error("Commercial order failed", error); return res.status(502).json({ error: "Porudžbina nije sačuvana." }); }
}
