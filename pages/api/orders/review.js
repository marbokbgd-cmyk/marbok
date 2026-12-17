import { createClient } from "next-sanity";
import clientConfig from "@/sanity/config/client-config";
import { IS_COMMERCIAL_SITE } from "@/config/site";
import { requireCommercialOwner } from "@/server/requireCommercialOwner";
import { legacyPib, summarize } from "@/server/storeReview.mjs";

export default async function handler(req, res) {
    if (!IS_COMMERCIAL_SITE) return res.status(404).end();
    if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        return res.status(405).end();
    }
    const owner = await requireCommercialOwner(req, res);
    if (!owner) return;
    const { id } = req.query;
    if (typeof id !== "string" || !id || id.length > 128) return res.status(400).end();
    try {
        if (!process.env.SANITY_API_TOKEN) throw new Error();
        const client = createClient({ ...clientConfig, token: process.env.SANITY_API_TOKEN, useCdn: false });
        const stores = await client.fetch(`*[_type == "store" && !(_id in path("drafts.**"))]{_id,name,pib}`);
        const store = stores.find(s => s._id === id);
        if (!store) return res.status(404).end();
        const pib = legacyPib(store, stores);
        const orders = await client.fetch(`*[_type == "order" && firebaseUid == $uid &&
            !(_id in path("drafts.**")) && (storeId == $id ||
            (!defined(storeId) && $pib != null && string(pib) == $pib && customerName == $name))
        ] | order(createdAt desc)[0...501]{
            storeId,pib,customerName,createdAt,totalPrice,items[]{productKey,name}
        }`, { id, uid: owner.localId, pib, name: store.name || "" });
        return res.status(200).json({
            ...summarize(orders.slice(0, 500), store),
            limited: orders.length > 500, directOnly: !pib
        });
    } catch {
        return res.status(502).json({ error: "Pregled trenutno nije dostupan." });
    }
}
