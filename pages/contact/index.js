import { resolveVariant } from "@/utils/variant.mjs";
import {usePortal} from "@/components/Portal/usePortal";
import {catalog,unit} from "@/utils/portal.mjs";
import ContactForm from "@/components/ContactForm/ContactForm";
import styles from "./Contact.module.css";
import { getPages, getCategories, getStores } from "@/sanity/sanity-utils";
import { usePages, useCategories } from "@/hooks/usePages";
import Layout from "@/components/Layout/Layout";
import { useCart } from "@/hooks/useCart";
import Checkout from "@/components/Checkout/Checkout";

import { useStore } from "@/context/StoreContext";

function Contact({ initialPages, initialCategory, initialStores }) {
    const pages = usePages() || initialPages;
    const categories = useCategories() || initialCategory;
    const { cart: raw, setQuantity, removeFromCart } = useCart();
    const {data} = usePortal();
    const products = catalog(categories,data?.specs);
    const cart = raw?.map(item=>{
        const p = resolveVariant(products,item);
        return {...item,productId:p?._id||item.productId,name:p?.name||item.name,image:p?.image||item.image,price:String(unit(p?.price ?? item.price,item.productKey,item.quantity,data?.rules||[])),unavailable:!p||p.stock===false};
    });
    const { selectedStore } = useStore();

    return (
        <Layout pages={pages} categories={categories} stores={initialStores}>
            {(filteredProducts) => (
                <div className={styles.container}>
                    <Checkout setQuantity={setQuantity} cart={cart} removeFromCart={removeFromCart} />
                    <div className={styles.line}></div>
                    <ContactForm selectedStore={selectedStore} pricedCart={cart} />
                </div>
            )}
        </Layout>
    );
}

export async function getServerSideProps({ req }) {
    const initialPages = await getPages();
    const initialCategory = await getCategories();
    const initialStores = await getStores();

    return {
        props: {
            initialPages,
            initialCategory,
            initialStores,
        },
    };
}

export default Contact;
