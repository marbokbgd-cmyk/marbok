import { createClient } from "next-sanity";
import clientConfig from "@/sanity/config/client-config";
import { requirePortalUser } from "@/server/requirePortalUser";
import { IS_COMMERCIAL_SITE } from "@/config/site";
import { legacyPib } from "@/server/storeReview.mjs";
import { defaults, validConfig, terms, states } from "@/utils/portal.mjs";

async function save(client, id, rev, value) {
  const doc = { _id: id, _type: "portalData", value: JSON.stringify(value) };
  return rev
    ? client.patch(id).ifRevisionId(rev).set({ value: doc.value }).commit()
    : client.create(doc);
}
export default async function handler(req, res) {
  if (!["GET", "POST"].includes(req.method)) return res.status(405).end();
  const user = await requirePortalUser(req, res);
  if (!user) return;
  const admin = req.query.mode === "admin";
  if ((admin || req.method === "POST") && (!IS_COMMERCIAL_SITE || !admin))
    return res.status(403).end();
  const token = process.env.SANITY_API_TOKEN;
  if (!token) return res.status(503).end();
  const client = createClient({ ...clientConfig, token, useCdn: false });
  try {
    if (req.method === "POST") {
      const { config, rev, pick } = req.body || {};
      if (config) {
        if (!validConfig(config)) return res.status(400).end();
        const saved = await save(client, "portal.settings", rev, config);
        return res.json({ rev: saved._rev });
      }
      if (
        !pick ||
        !/^[-a-zA-Z0-9_]{1,100}$/.test(pick.id) ||
        !states.includes(pick.status) ||
        !Array.isArray(pick.counts)
      )
        return res.status(400).end();
      const order = await client.fetch(
        `*[_type=="order" && _id==$id][0]{items[]{quantity}}`,
        { id: pick.id },
      );
      if (
        !order?.items?.length ||
        pick.counts.length !== order.items.length ||
        !pick.counts.every(
          (n, i) =>
            Number.isInteger(n) &&
            n >= 0 &&
            n <= Number(order.items[i].quantity) &&
            (states.indexOf(pick.status) < 2 ||
              n === Number(order.items[i].quantity)),
        )
      )
        return res.status(400).end();
      const saved = await save(client, "picking." + pick.id, rev, {
        status: pick.status,
        counts: pick.counts,
      });
      return res.json({ rev: saved._rev });
    }
    const doc = await client.getDocument("portal.settings");
    const config = doc ? JSON.parse(doc.value) : defaults();
    const id =
      IS_COMMERCIAL_SITE && typeof req.query.id === "string"
        ? req.query.id
        : "";
    const uid = user.localId;
    const target = IS_COMMERCIAL_SITE
      ? id
        ? "store:" + id
        : ""
      : "user:" + uid;
    if (admin) {
      const orders =
        await client.fetch(`*[_type=="order" && !(_id in path("drafts.**"))] | order(createdAt desc)[0...1001]{
 _id,orderNumber,createdAt,customerName,storeId,salesRep,firebaseUid,totalPrice,items[]{name,productId,productKey,price,quantity}
 }`);
      const picks = orders.length
        ? await client.fetch(
            `*[_type=="portalData" && _id in $ids]{_id,_rev,value}`,
            { ids: orders.map((o) => "picking." + o._id) },
          )
        : [];
      const map = new Map(
        picks.map((p) => [p._id, { ...JSON.parse(p.value), rev: p._rev }]),
      );
      return res.json({
        config,
        rev: doc?._rev || null,
        limited: orders.length > 1000,
        orders: orders
          .slice(0, 1000)
          .map((o) => ({ ...o, pick: map.get("picking." + o._id) })),
      });
    }
    let pib = null,
      name = "";
    if (id) {
      const stores = await client.fetch(
        `*[_type=="store" && !(_id in path("drafts.**"))]{_id,pib,name}`,
      );
      const store = stores.find((s) => s._id === id);
      if (!store) return res.status(404).end();
      pib = legacyPib(store, stores);
      name = store.name || "";
    }
    const orders = target
      ? await client.fetch(
          `*[_type=="order" && !(_id in path("drafts.**")) && firebaseUid==$uid &&
 ((!$commercial && !defined(storeId) && coalesce(portal,"b2b")=="b2b") || ($commercial && (storeId==$id || (!defined(storeId)&&$pib!=null&&string(pib)==$pib&&customerName==$name))))]
 | order(createdAt desc)[0...100]{orderNumber,createdAt,totalPrice,items[]{productId,productKey,quantity,name}}`,
          { uid, commercial: IS_COMMERCIAL_SITE, id, pib, name },
        )
      : [];
    return res.json({
      orders,
      rules: terms(config, target),
      specs: config.specs.map(({ key, brand, barcode, restocked, stock }) => ({
        key,
        brand,
        barcode,
        restocked,
        stock: stock == null ? null : stock > 0,
      })),
    });
  } catch (e) {
    return res.status(e.statusCode === 409 ? 409 : 502).end();
  }
}
