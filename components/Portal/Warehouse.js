import { resolveVariant } from "@/utils/variant.mjs";
import { useState } from "react";
import { picking, states, clean } from "@/utils/portal.mjs";
import Scanner from "./Scanner";
import s from "./Portal.module.css";

export default function Warehouse({ orders, specs, list, save }) {
  const [q, search] = useState(""),
    [status, filter] = useState(""),
    [id, select] = useState("");
  const rows = orders.filter(
    (o) =>
      o.items?.length &&
      (!status || status === (o.pick?.status || states[0])) &&
      clean(o.orderNumber + " " + o.customerName).includes(clean(q)),
  );
  const current = orders.find((o) => o._id === id);
  return (
    <>
      <div className={s.row}>
        <input
          type="search"
          placeholder="Kupac ili broj porudžbine"
          value={q}
          onChange={(e) => {
            search(e.target.value);
            select("");
          }}
        />
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => {
            filter(e.target.value);
            select("");
          }}
        >
          <option value="">Svi statusi</option>
          {states.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
      </div>
      <label>
        Lista za pripremu
        <select value={id} onChange={(e) => select(e.target.value)}>
          <option value="">Izaberi porudžbinu ({rows.length})</option>
          {rows.map((o) => (
            <option key={o._id} value={o._id}>
              {o.customerName} · {o.orderNumber} · {o.pick?.status || states[0]}
            </option>
          ))}
        </select>
      </label>
      {current && (
        <Sheet
          key={id + ":" + current.pick?.rev}
          order={current}
          specs={specs}
          list={list}
          save={save}
        />
      )}
    </>
  );
}
function Sheet({ order, specs, list, save }) {
  const [height, setHeight] = useState(150),
    [code, setCode] = useState(""),
    [notice, say] = useState("");
  const [counts, set] = useState(
    order.pick?.counts || order.items.map(() => 0),
  );
  const [status, change] = useState(order.pick?.status || states[0]);
  const { lines, boxes, kg, pallets } = picking(
    order.items.map((p, i) => ({ ...p, productId:p.productId||resolveVariant(list,p)?._id, i })),
    specs,
    height,
  );
  const complete = lines.every((p) => counts[p.i] === Number(p.quantity));
  function update(i, n) {
    if (!Number.isInteger(n) || n < 0 || n > Number(order.items[i].quantity))
      return say("Proverite količinu.");
    set((old) => old.map((v, j) => (i === j ? n : v)));
    if (states.indexOf(status) > 1) change(states[1]);
    say("Izmena još nije sačuvana.");
  }
  function scan(raw) {
    const value = raw.trim();
    const found = lines.filter(
      (p) =>
        (p.productKey === value && list.filter(x=>x.productKey===value).length===1) ||
        String(
          p.barcode ||
            resolveVariant(list,p)?.barcode ||
            "",
        ) === value,
    );
    if (!value || found.length !== 1)
      return say("Proverite ukus. Skenirajte jedinstven barkod ili ručno potvrdite stavku.");
    const p = found[0];
    update(p.i, counts[p.i] + 1);
    setCode("");
  }
  return (
    <div className={s.sheet}>
      <h3>
        {order.customerName} · {order.orderNumber}
      </h3>
      <div className={s.row}>
        <label>
          Visina robe na paleti (cm)
          <input
            type="number"
            min="1"
            value={height}
            onChange={(e) => setHeight(e.target.value)}
          />
        </label>
        <b>Kartoni · {Number.isFinite(boxes) ? boxes : "—"}</b>
        <b>kg · {Number.isFinite(kg) ? kg.toFixed(2) : "—"}</b>
        <b>Palete · {Number.isFinite(pallets) ? pallets : "—"}</b>
      </div>
      <small>
        Procena za pune kartone i paletu 120 × 80 cm prema zapremini. Raspored i
        ograničenja težine proverite zasebno. Za crticom označene vrednosti
        nedostaju mere ili pakovanje.
      </small>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          scan(code);
        }}
      >
        <input
          placeholder="Šifra ili barkod"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
        <button>Potvrdi jedinicu</button>
        <Scanner onCode={scan} />
      </form>
      <p role="status">{notice}</p>
      {lines.map((p) => (
        <div className={s.row} key={p.i}>
          <strong>
            {p.place} · {p.name} · {p.productKey}
          </strong>
          <label>
            Pripremljeno
            <input
              type="number"
              min="0"
              max={p.quantity}
              value={counts[p.i]}
              onChange={(e) => update(p.i, Number(e.target.value))}
            />
          </label>
          <span>/ {p.quantity}</span>
          <button
            aria-pressed={counts[p.i] === Number(p.quantity)}
            onClick={() => update(p.i, Number(p.quantity))}
          >
            Sve ✓
          </button>
        </div>
      ))}
      <div className={s.row}>
        <select
          aria-label="Novi status"
          value={status}
          onChange={(e) => change(e.target.value)}
        >
          {states.map((x, i) => (
            <option key={x} disabled={i >= 2 && !complete}>
              {x}
            </option>
          ))}
        </select>
        <button
          className={s.primary}
          onClick={() =>
            save(null, { id: order._id, rev: order.pick?.rev, counts, status })
          }
        >
          Sačuvaj pripremu
        </button>
        <button onClick={() => window.print()}>Odštampaj</button>
      </div>
    </div>
  );
}
