import { identity } from "@/utils/variant.mjs";
import { useState } from "react";
import { useQuery, useQueryClient } from "react-query";
import { useStore } from "@/context/StoreContext";
import { dateKey, money, validConfig } from "@/utils/portal.mjs";
import { insights } from "@/utils/insights.mjs";
import { request } from "./usePortal";
import Warehouse from "./Warehouse";
import s from "./Portal.module.css";

export default function Management({ view, stores, list }) {
  const client = useQueryClient();
  const { selectedStore } = useStore();
  const { data, refetch, error } = useQuery(
    "management",
    () => request("mode=admin"),
    { cacheTime: 0, retry: 1, refetchOnWindowFocus: false },
  );
  const [busy, set] = useState(false),
    [status, say] = useState("");
  if (!data)
    return (
      <p>
        {error ? error.message : "Učitavanje podataka…"}{" "}
        {error && <button onClick={() => refetch()}>Osveži</button>}
      </p>
    );
  const { config, orders, rev } = data;
  async function save(config, pick) {
    if (busy) return;
    if (config && !validConfig(config)) {
      say("Proverite količine, cene, datume i obavezna polja.");
      return;
    }
    set(true);
    say("");
    try {
      const r = await request("mode=admin", {
        config,
        pick,
        rev: pick ? pick.rev : rev,
      });
      client.setQueryData(
        "management",
        pick
          ? {
              ...data,
              orders: orders.map((o) =>
                o._id === pick.id ? { ...o, pick: { ...pick, rev: r.rev } } : o,
              ),
            }
          : { ...data, config, rev: r.rev },
      );
      if (!pick) client.invalidateQueries("portal");
      say("Sačuvano.");
    } catch (e) {
      say(e.message);
    } finally {
      set(false);
    }
  }
  return (
    <div>
      <div className={s.row}>
        <h3>{view}</h3>
        <button
          onClick={() => {
            say("");
            refetch();
          }}
          disabled={busy}
        >
          Osveži
        </button>
      </div>
      {data.limited && (
        <p>
          Prikaz obuhvata poslednjih 1.000 porudžbina. Stariji periodi mogu biti
          nepotpuni.
        </p>
      )}
      <p role="status">{busy ? "Čuvanje…" : status}</p>
      <fieldset disabled={busy}>
        {view === "Direktor" ? (
          <Director
            orders={orders}
            list={list}
            specs={config.specs}
            stores={stores}
          />
        ) : view === "Magacin" ? (
          <Warehouse
            orders={orders}
            specs={config.specs}
            list={list}
            save={save}
          />
        ) : view === "Cenovnici" ? (
          <Pricing
            config={config}
            orders={orders}
            stores={stores}
            selected={selectedStore}
            save={save}
          />
        ) : (
          <Specs config={config} save={save} list={list} />
        )}
      </fieldset>
      <datalist id="stockKeys">
        {list.map((p) => (
          <option value={p.productKey} key={identity(p)}>
            {p.name}
          </option>
        ))}
      </datalist>
    </div>
  );
}
function Director({ orders, list, specs, stores }) {
  const [period, set] = useState("Mesec");
  const r = insights(orders, list, specs, period);
  const [mode, choose] = useState("Najprodavaniji");
  const rows =
    mode === "Najprodavaniji"
      ? r.ranking.filter((p) => p.qty)
      : mode === "Najslabiji"
        ? [...r.ranking].reverse()
        : r.ranking.filter((p) => p.need > 0).sort((a, b) => b.need - a.need);
  return (
    <>
      <div className={s.tabs}>
        {["Dan", "Mesec", "Godina"].map((p) => (
          <button key={p} aria-pressed={period === p} onClick={() => set(p)}>
            {p}
          </button>
        ))}
      </div>
      <p>
        Porudžbine oba portala od početka perioda do danas. Fakture i povraćaji
        nisu uključeni.
      </p>
      <div className={s.grid}>
        <article>
          Poručeno<b>{money(r.total)}</b>
          {r.count} porudžbina
        </article>
        <article>
          Isti period prošle godine<b>{money(r.last)}</b>
          {r.last > 0 && ((r.total / r.last - 1) * 100).toFixed(1) + "%"}
        </article>
        <article>
          Bez porudžbine 30+ dana<b>{r.inactive.length}</b>objekata ili naloga
        </article>
      </div>
      {!!r.invalid && <p>Nepotpuni zapisi · {r.invalid}</p>}
      <div className={s.tabs}>
        {["Najprodavaniji", "Najslabiji", "Za nabavku"].map((t) => (
          <button key={t} aria-pressed={mode === t} onClick={() => choose(t)}>
            {t}
          </button>
        ))}
      </div>
      <p>
        {mode === "Za nabavku"
          ? "Količina za ponavljanje potražnje u izabranom periodu, umanjena za ručno unetu zalihu."
          : "Procena razlike koristi trenutnu nabavnu cenu po jedinici. Crtica označava da cena nedostaje."}
      </p>
      <div className={s.scroll}>
        <table>
          <thead>
            <tr>
              <th>Artikal</th>
              <th>Količina</th>
              <th>Vrednost</th>
              <th>{mode === "Za nabavku" ? "Dopuna" : "Razlika"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.name} · {p.key}
                </td>
                <td>{p.qty}</td>
                <td>{money(p.value)}</td>
                <td>
                  {mode === "Za nabavku"
                    ? p.need
                    : p.profit == null
                      ? "—"
                      : money(p.profit)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && <p>Nema odgovarajućih stavki.</p>}
      <details>
        <summary>Brendovi · vrednost i procenjena razlika</summary>
        {r.brands.map((b) => (
          <p key={b.name}>
            {b.name} · {money(b.value)} ·{" "}
            {b.profit == null ? "—" : money(b.profit)}
          </p>
        ))}
      </details>
      <details>
        <summary>Po komercijalisti</summary>
        {r.reps.map(([name, value]) => (
          <p key={name}>
            {name} · {money(value)}
          </p>
        ))}
        <small>
          Obuhvata samo porudžbine sa unetom oznakom komercijaliste.
        </small>
      </details>
      <details>
        <summary>Po nalogu koji je uneo porudžbinu</summary>
        {r.users.map(([uid, v]) => (
          <p key={uid}>
            {uid} · {money(v)}
          </p>
        ))}
        <small>Zajednički nalog ne razdvaja pojedinačne komercijaliste.</small>
      </details>
      <details>
        <summary>Za kontakt · {r.inactive.length}</summary>
        {r.inactive.map((b, i) => (
          <p key={i}>
            {b.name} · {b.days} dana
          </p>
        ))}
      </details>
    </>
  );
}

function Pricing({ config, orders, stores, selected, save }) {
  const { groups, rules } = config;
  const targets = new Map(
    stores.map((o) => ["store:" + o._id, o.name + " · " + (o.address || "")]),
  );
  for (const o of orders)
    if (o.firebaseUid && !o.storeId && !targets.has("user:" + o.firebaseUid))
      targets.set(
        "user:" + o.firebaseUid,
        (o.customerName || "B2B") + " · " + o.firebaseUid,
      );
  const [target, set] = useState(selected ? "store:" + selected._id : "");
  const group = groups.find((g) => g.target === target);
  const options = [...new Set(groups.map((g) => "group:" + g.name))];
  function add(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    const r = {
      target,
      key: v.key.trim(),
      kind: v.kind,
      min: Number(v.min),
      amount: Number(v.amount),
      from: v.from,
      to: v.to,
    };
    if (
      r.key &&
      !Array.from(document.getElementById("stockKeys").options).some(
        (x) => x.value === r.key,
      )
    )
      return alert("Šifra nije u katalogu.");
    if (
      validConfig({ ...config, rules: [...rules, r] }) &&
      confirm(
        "Aktivirati pravilo za " +
          (targets.get(target) || target) +
          " · " +
          (r.key || "svi artikli") +
          " · " +
          r.amount +
          (r.kind === "percent" ? "%" : " RSD") +
          " od " +
          r.min +
          "?",
      )
    )
      save({ ...config, rules: [...rules, r] });
    else if (!validConfig({ ...config, rules: [...rules, r] }))
      alert("Proverite iznos, period i šifru. Fiksna cena zahteva šifru.");
  }
  return (
    <>
      <p>
        Najpovoljnija cena važi u korpi. Rabati se ne sabiraju. Pravilo za šifru važi za sve njene ukuse, a količina se računa po ukusu. Cene za objekat
        važe u Komercijali, za nalog u B2B portalu.
      </p>
      <label>
        Kupac ili grupa
        <select value={target} onChange={(e) => set(e.target.value)}>
          <option value="">Izaberite</option>
          {[...targets].map(([id, n]) => (
            <option value={id} key={id}>
              {n}
            </option>
          ))}
          {options.map((t) => (
            <option key={t} value={t}>
              Grupa · {t.slice(6)}
            </option>
          ))}
        </select>
      </label>
      {target && !target.startsWith("group:") && (
        <form
          key={target}
          onSubmit={(e) => {
            e.preventDefault();
            const name = e.currentTarget.groupName.value.trim();
            const next = groups.filter((g) => g.target !== target);
            if (name) next.push({ name, target });
            if (confirm("Promeniti grupu kupca i primeniti njene uslove?"))
              save({ ...config, groups: next });
          }}
        >
          <label>
            Grupa kupca
            <input
              name="groupName"
              defaultValue={group?.name || ""}
              placeholder="Prazno uklanja grupu"
            />
          </label>
          <button>Sačuvaj grupu</button>
        </form>
      )}
      {target && (
        <form onSubmit={add}>
          <label>
            Šifra artikla
            <input name="key" list="stockKeys" placeholder="Prazno za sve" />
          </label>
          <label>
            Uslov
            <select name="kind">
              <option value="percent">Rabat %</option>
              <option value="price">Cena u RSD</option>
            </select>
          </label>
          <label>
            Iznos
            <input name="amount" type="number" min=".01" step=".01" required />
          </label>
          <label>
            Od količine
            <input name="min" type="number" min="1" defaultValue="1" required />
          </label>
          <label>
            Od
            <input type="date" name="from" />
          </label>
          <label>
            Do
            <input type="date" name="to" />
          </label>
          <button className={s.primary}>Dodaj pravilo</button>
        </form>
      )}
      <h4>Sva pravila · {rules.length}</h4>
      {rules.map((r, i) => (
        <div className={s.row} key={i}>
          <span>
            {targets.get(r.target) || r.target} · {r.key || "Svi artikli"} ·{" "}
            {r.amount}
            {r.kind === "percent" ? "%" : " RSD"} od {r.min} ·{" "}
            {r.from || "početak"} — {r.to || "bez roka"}
          </span>
          <button
            onClick={() =>
              confirm("Ukloniti ovo pravilo?") &&
              save({ ...config, rules: rules.filter((_, j) => j !== i) })
            }
          >
            Ukloni
          </button>
        </div>
      ))}
    </>
  );
}
function Specs({ config, save, list }) {
  const [key, set] = useState("");
  const [id,choose]=useState("");
  const matches=list.filter(p=>p.productKey===key);
  const item=matches.length===1?matches[0]:matches.find(p=>identity(p)===id);
  const variantKey=item?identity(item):"";
  const prev = config.specs.find(p=>p.key===variantKey)??config.specs.find(p=>p.key===key);
  function submit(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of [
      "kg",
      "units",
      "length",
      "width",
      "height",
      "cost",
      "stock",
    ])
      v[k] = v[k] === "" ? null : Number(v[k]);
    const restocked =
      prev?.stock === 0 && v.stock > 0 ? dateKey() : prev?.restocked || "";
    if (
      v.stock === 0 &&
      !confirm("Označiti artikal kao nedostupan za poručivanje?")
    )
      return;
    save({
      ...config,
      specs: [
        ...config.specs.filter((p) => p.key !== variantKey),
        { key:variantKey, ...v, restocked },
      ],
    });
  }
  return (
    <>
      <label>
        Šifra iz kataloga
        <input
          list="stockKeys"
          value={key}
          onChange={(e) => {set(e.target.value);choose("")}}
        />
      </label>
      {matches.length>1&&<label>Ukus / varijanta<select value={id} onChange={e=>choose(e.target.value)}>
      <option value="">Izaberite ukus</option>
      {matches.map(p=><option key={identity(p)} value={identity(p)}>{p.name}</option>)}
      </select></label>}
      <p>
        Zaliha se unosi ručno. Nula zaustavlja poručivanje, prazno znači
        nepoznato. Unesite cenu i zalihu za istu jedinicu koja se poručuje.
      </p>
      {item && (
        <>
          <h4>{item.name}</h4>
          <form key={variantKey} onSubmit={submit}>
            {Object.entries({
              brand: "Brend",
              barcode: "Barkod",
              place: "Lokacija",
              units: "Jedinica u kartonu",
              kg: "kg po kartonu",
              length: "Dužina (cm)",
              width: "Širina (cm)",
              height: "Visina (cm)",
              cost: "Nabavna cena (RSD)",
              stock: "Zaliha",
            }).map(([k, label], i) => (
              <label key={k}>
                {label}
                <input
                  name={k}
                  type={i < 3 ? "text" : "number"}
                  min={i < 3 ? undefined : i >= 8 ? 0 : 0.001}
                  step={k === "units" ? 1 : "any"}
                  defaultValue={prev?.[k] ?? item[k] ?? ""}
                />
              </label>
            ))}
            <button className={s.primary}>Sačuvaj podatke</button>
          </form>
        </>
      )}
    </>
  );
}
