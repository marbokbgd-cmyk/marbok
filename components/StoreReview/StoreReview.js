import { useEffect, useState } from "react";
import { auth } from "@/config/firebase";
import styles from "./StoreReview.module.css";

const money = new Intl.NumberFormat("sr-Latn-RS", { style: "currency", currency: "RSD" });
const ageText = days => days === 0 ? "Danas" : days === 1 ? "Juče" : "Pre " + days + " dana";

export default function StoreReview({ store }) {
    const [open, setOpen] = useState(false);
    const [data, setData] = useState(null);
    const [error, setError] = useState(false);
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
        if (!open) return;
        const controller = new AbortController();
        async function load() {
            try {
                await auth.authStateReady();
                const token = await auth.currentUser?.getIdToken();
                if (!token || controller.signal.aborted) throw new Error();
                const response = await fetch("/api/orders/review?id=" + encodeURIComponent(store._id), {
                    headers: { Authorization: "Bearer " + token }, signal: controller.signal
                });
                if (!response.ok) throw new Error();
                const result = await response.json();
                if (!controller.signal.aborted) setData(result);
            } catch {
                if (!controller.signal.aborted) setError(true);
            }
        }
        load();
        return () => controller.abort();
    }, [open, store._id, attempt]);

    return (
        <section className={styles.panel}>
            <button type="button" aria-expanded={open} onClick={() => {
                setData(null);
                setError(false);
                setOpen(!open);
            }}>
                <span>Pregled porudžbina · {store.name}</span><span aria-hidden="true">{open ? "−" : "+"}</span>
            </button>
            {open && <div className={styles.body} aria-live="polite">
                {error ? <p>Pregled nije dostupan. <button type="button" onClick={() => {
                    setError(false);
                    setAttempt(n => n + 1);
                }}>Pokušaj ponovo</button></p> : data ? <Report data={data} /> : "Učitavanje porudžbina…"}
            </div>}
        </section>
    );
}

function Report({ data }) {
    const last = data.recent[0];
    return <>
        {data.limited && <strong>Prikaz je ograničen na poslednjih 500 porudžbina. Zbir za period može biti nepotpun.</strong>}
        {last ? <>
            <p>Poslednja porudžbina · <strong>{ageText(last.age)}</strong> · {money.format(last.amount)}</p>
            <div className={styles.grid}>
                <div>Poslednjih 30 dana<b>{money.format(data.current)}</b>
                    {data.change !== null && <span>{data.change > 0 ? "+" : ""}{data.change.toFixed(1).replace(".", ",")}% u odnosu na prethodnih 30 dana</span>}
                </div>
                <div>Prethodnih 30 dana<b>{money.format(data.previous)}</b></div>
                <div>Prosek za 30 dana<b>{data.average === null ? "—" : money.format(data.average)}</b></div>
                <div>U poslednjih 30 dana<b>Porudžbine · {data.count}</b>Različiti artikli · {data.distinct}</div>
            </div>
            <h3>Predlozi za dopunu ({data.missed.length})</h3>
            <p>Artikli poručeni bar dva puta, ali nijednom u poslednjih 30 dana.</p>
            {data.missed.length > 0 && <ul>{data.missed.map(item =>
                <li key={item.key}><span>{item.name} · {item.key}</span><span>{ageText(item.age)}</span></li>
            )}</ul>}
            <h3>Poslednje porudžbine</h3>
            <ul>{data.recent.map((order, index) =>
                <li key={index}><span>{order.date.split("-").reverse().join(".")}. · Stavki {order.lines}</span>
                    <strong>{money.format(order.amount)}</strong></li>
            )}</ul>
        </> : <p>Nema povezanih porudžbina za ovaj objekat.</p>}
        <small>Samo porudžbine sa vašeg naloga. Prikazani iznosi ne potvrđuju fakturisanje.
            {data.directOnly ? " Zbog zajedničkog ili neispravnog PIB-a računaju se samo zapisi sa oznakom objekta."
                : " Starije porudžbine povezane po PIB-u i nazivu objekta · " + data.legacy}
            {data.excluded > 0 && " Izostavljeni nepotpuni zapisi · " + data.excluded}
        </small>
    </>;
}
