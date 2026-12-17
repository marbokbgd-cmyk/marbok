import {combine} from "@/utils/portal.mjs";
import { useQueryClient, useMutation, useQuery } from "react-query";

const readCartItems = () => {
  if (typeof window === "undefined") return [];

  try {
    const storedCart = window.localStorage.getItem("cart");
    if (!storedCart) return [];

    const parsedCart = JSON.parse(storedCart);
    return Array.isArray(parsedCart) ? parsedCart : [];
  } catch (error) {
    console.warn("Sačuvana korpa nije ispravna i biće zanemarena.", error);
    return [];
  }
};

const writeCartItems = (items) => {
  if (typeof window === "undefined") return;

  try {
    window.localStorage.setItem("cart", JSON.stringify(items));
  } catch (error) {
    throw new Error("Nema prostora za čuvanje korpe.");
  }
};

export function useCart() {
  const queryClient = useQueryClient();
  const initialCartItems = readCartItems();

  const addToCart = useMutation(
    async (product) => {
      const newCartItems = combine(readCartItems(), Array.isArray(product) ? product : [product]);
      writeCartItems(newCartItems);
      return product;
    },
    {
      onSuccess: () => {
        queryClient.invalidateQueries("cart");
      },
    }
  );

  const removeFromCart = (index) => {
    const updatedCart = [...initialCartItems];
    updatedCart.splice(index, 1);
    writeCartItems(updatedCart);
    queryClient.invalidateQueries("cart"); // Invalidate the 'cart' query to refetch
  };

  const setQuantity = (index,quantity) => {
    if(!Number.isInteger(quantity)||quantity<1||quantity>10000)return;
    const rows=readCartItems();
    if(!rows[index])return;
    rows[index]={...rows[index],quantity};
    writeCartItems(rows);
    queryClient.setQueryData("cart",rows);
  };

  const clearCart = () => {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem("cart");
      } catch (error) {
        console.warn("Korpa nije mogla da se obriše.", error);
      }
    }
    queryClient.invalidateQueries("cart"); // Invalidate the 'cart' query to refetch
  };

  const { data: cart, isLoading } = useQuery("cart", () => {
    return readCartItems();
  });
  return { setQuantity, addToCart, removeFromCart, clearCart, cart, isLoading };
}
