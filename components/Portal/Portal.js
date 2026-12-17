import { identity,resolveVariant } from "@/utils/variant.mjs";
import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCart } from "@/hooks/useCart";
import { urlFromThumbnail } from "@/utils/image";
import {
  catalog,
  findProducts,
  unit,
  number,
  money,
  dateKey,
} from "@/utils/portal.mjs";
import { usePortal } from "./usePortal";
import Scanner from "./Scanner";
import s from "./Portal.module.css";
const Management = dynamic(() => import("./Management"), {
  loading: () => <p>Učitavanje…</p>,
});
const tabs = [
  "Svi artikli",
  "Omiljeni",
  "Često poručujem",
  "Novo",
  "Ponovo dostupno",
  "Akcije",
  "Porudžbine",
];
const ownerTabs = ["Direktor", "Cenovnici", "Magacin", "Podaci o robi"];
export default function Portal({ user, categories, stores, admin }) {
  const { data, isError, refetch } = usePortal();
  const { cart, addToCart } = useCart();
  const [view, show] = useState(""),
    [query, search] = useState(""),
    [limit, more] = useState(12),
    [message, notify] = useState("");
  const [favorites, mark] = useState([]);
  const storage = "marbok:favorites:" + user.uid;
  useEffect(() => {
    try {
      const a = JSON.parse(localStorage.getItem(storage));
      if (Array.isArray(a)) mark(a);
    } catch {}
  }, [storage]);
  function favorite(product) {
    const key=identity(product);
    const next = isFavorite(product)
      ? favorites.filter((k) => k !== key && k !== product.productKey)
      : [...favorites, key];
    mark(next);
    try {
      localStorage.setItem(storage, JSON.stringify(next));
    } catch {
      notify("Omiljeni će važiti do zatvaranja stranice.");
    }
  }
  const list = useMemo(
    () => catalog(categories, data?.specs),
    [categories, data?.specs],
  );
  function isFavorite(p){
    return favorites.includes(identity(p)) || (favorites.includes(p.productKey) && list.filter(x=>x.productKey===p.productKey).length===1)
  }
  const { orders = [], rules = [] } = data || {};
  const counts = new Map();
  orders.forEach((o) =>
    o.items?.forEach((i) => {
      if (!i) return;
      const id = identity(resolveVariant(list,i) || i);
      counts.set(id,(counts.get(id)||0)+1);
    }),
  );
  const last = orders[0]?.createdAt;
  const selected = list.filter((p) => {
    switch (view) {
      case "Za ponuditi":
        return !counts.has(identity(p)) && p.stock !== false;
      case "Omiljeni":
        return isFavorite(p);
      case "Često poručujem":
        return counts.has(identity(p));
      case "Novo":
        return last
          ? Date.parse(p._createdAt) > Date.parse(last)
          : p.section === "Novi proizvodi" ||
              Date.now() - Date.parse(p._createdAt) < 30 * 86400000;
      case "Ponovo dostupno":
        return (
          p.stock === true &&
          p.restocked &&
          (!last || p.restocked >= dateKey(new Date(last)))
        );
      case "Akcije":
        return rules.some(
          (r) =>
            (!r.key || r.key === p.productKey) &&
            unit(p.price, p.productKey, r.min, [r]) < number(p.price),
        );
      default:
        return true;
    }
  });
  if (view === "Često poručujem")
    selected.sort(
      (a, b) => counts.get(identity(b)) - counts.get(identity(a)),
    );
  const results = findProducts(selected, query);
  function tab(v) {
    show(v);
    more(12);
    search("");
    notify("");
  }
  function lookup(value) {
    tab(tabs[0]);
    search(value);
  }
  async function add(items) {
    try {
      const rows = [];
      for (const i of items) {
        const p = resolveVariant(list,i);
        if (p && p.stock !== false && Number.isFinite(number(p.price)))
          rows.push({
            name: p.name,
            productKey: p.productKey,
            productId:p._id,
            quantity: i.quantity,
            image: p.image,
            price: String(p.price),
          });
      }
      if (!rows.length) throw Error("Proverite ukus i dostupnost. Izaberite artikal u katalogu.");
      await addToCart.mutateAsync(rows);
      notify(
        "Dodato u korpu · " +
          rows.length +
          (rows.length < items.length
            ? " · Preskočeno nedostupnih ili nejasnih stavki " + (items.length - rows.length)
            : ""),
      );
    } catch (e) {
      notify(e.message);
    }
  }
  return (
    <section className={s.root} aria-label="Moj Marbok">
      <div className={s.row}>
        <input
          type="search"
          value={query}
          onFocus={() => {
            if (!view || ownerTabs.includes(view) || view === "Porudžbine")
              tab(tabs[0]);
          }}
          onChange={(e) => lookup(e.target.value)}
          placeholder="Naziv, brend, šifra ili barkod"
          aria-label="Pretraži sve kategorije"
        />
        <Scanner onCode={lookup} />
        <button
          type="button"
          className={s.primary}
          onClick={() => tab(view ? "" : "Svi artikli")}
        >
          {view ? "Zatvori" : "Moj Marbok"}
        </button>
      </div>
      {view && (
        <>
          <div className={s.tabs}>
            {[...tabs, ...(admin ? ["Za ponuditi", ...ownerTabs] : [])].map(
              (t) => (
                <button
                  key={t}
                  aria-pressed={view === t}
                  onClick={() => tab(t)}
                >
                  {t}
                </button>
              ),
            )}
          </div>
          {message && (
            <p role="status">
              {message} · <Link href="/contact">Proveri korpu</Link>
            </p>
          )}
          {isError && (
            <p>
              Uslovi i istorija nisu učitani.{" "}
              <button onClick={() => refetch()}>Pokušaj ponovo</button>
            </p>
          )}
          {admin && ownerTabs.includes(view) ? (
            <Management view={view} stores={stores || []} list={list} />
          ) : view === "Porudžbine" ? (
            <>
              <h3>Moje porudžbine</h3>
              <p>
                Do 100 poslednjih porudžbina. Ponavljanje dodaje dostupne stavke
                u korpu po trenutnim cenama. Proverite količine pre slanja.
              </p>
              {!orders.length && (
                <p>{data ? "Nema povezanih porudžbina." : "Učitavanje…"}</p>
              )}
              {orders.map((o) => (
                <details key={o.orderNumber}>
                  <summary>
                    {o.createdAt?.slice(0, 10)} · {o.orderNumber} ·{" "}
                    {o.totalPrice}
                  </summary>
                  {o.items?.map((i, j) => (
                    <p key={j}>
                      {i?.quantity} × {i?.name} · {i?.productKey}
                    </p>
                  ))}
                  <button
                    disabled={addToCart.isLoading}
                    onClick={() => add(o.items || [])}
                  >
                    Ponovi porudžbinu
                  </button>
                </details>
              ))}
            </>
          ) : (
            <>
              <div className={s.row}>
                <h3>
                  {view} · {results.length}
                </h3>
                <Link href="/contact">Korpa ({cart?.length || 0}) →</Link>
              </div>
              {view === "Za ponuditi" && (
                <small>
                  Artikli kojih nema u najviše 100 poslednjih povezanih
                  porudžbina objekta.
                </small>
              )}
              {view === "Omiljeni" && (
                <small>Sačuvano za ovaj nalog na ovom uređaju.</small>
              )}
              {view === "Novo" && (
                <small>
                  {last
                    ? "Od poslednje porudžbine"
                    : "Novi artikli iz kataloga i unosi u poslednjih 30 dana"}
                </small>
              )}
              {!results.length && <p>Nema artikala za prikaz.</p>}
              <div className={s.grid}>
                {results.slice(0, limit).map((p) => (
                  <Product
                    key={identity(p)}
                    p={p}
                    rules={rules}
                    marked={isFavorite(p)}
                    toggle={() => favorite(p)}
                    add={add}
                    busy={addToCart.isLoading}
                  />
                ))}
              </div>
              {results.length > limit && (
                <button onClick={() => more(limit + 24)}>Prikaži još</button>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
function Product({ p, rules, marked, toggle, add, busy }) {
  const [quantity, set] = useState(1);
  const price = unit(p.price, p.productKey, quantity, rules);
  const unavailable = p.stock === false || !Number.isFinite(price);
  return (
    <article>
      <div className={s.row}>
        {p.image && (
          <img
            loading="lazy"
            src={urlFromThumbnail(p.image) + "?w=180&fit=max"}
            alt=""
          />
        )}
        <button
          onClick={toggle}
          aria-pressed={marked}
          aria-label={"Omiljeni · " + p.name}
        >
          {marked ? "♥" : "♡"}
        </button>
      </div>
      <strong>{p.name}</strong>
      <small>
        {p.productKey} {p.package ? " · " + p.package : ""}{" "}
        {p.brand ? " · " + p.brand : ""}
      </small>
      {rules
        .filter(
          (r) =>
            r.min > 1 &&
            (!r.key || r.key === p.productKey) &&
            unit(p.price, p.productKey, r.min, [r]) < number(p.price),
        )
        .map((r, j) => (
          <small key={j}>
            Od {r.min} · {money(unit(p.price, p.productKey, r.min, rules))}
          </small>
        ))}
      <b>{unavailable ? "Nedostupno" : money(price)}</b>
      <div className={s.row}>
        <input
          aria-label="Količina"
          type="number"
          min="1"
          max="10000"
          value={quantity}
          onChange={(e) => set(e.target.value)}
        />
        <button
          className={s.primary}
          disabled={unavailable || busy}
          onClick={() => add([{ ...p, quantity }])}
        >
          Dodaj
        </button>
      </div>
    </article>
  );
}
