import { auth } from "@/config/firebase";
import { useAuth } from "@/hooks/useAuth";
import { useStore } from "@/context/StoreContext";
import { IS_COMMERCIAL_SITE } from "@/config/site";
import { useQuery } from "react-query";

export async function request(query, body) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw Error("Prijavite se ponovo.");
  const res = await fetch("/api/portal?" + query, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok)
    throw Error(
      res.status === 409
        ? "Podaci su promenjeni. Osvežite prikaz i proverite izmene."
        : "Podaci nisu dostupni. Proverite vezu i pokušajte ponovo.",
    );
  return res.json();
}
export function usePortal() {
  const { user } = useAuth();
  const { selectedStore } = useStore();
  const id = IS_COMMERCIAL_SITE ? selectedStore?._id || "" : "";
  return useQuery(
    ["portal", user?.uid, id],
    () => request("id=" + encodeURIComponent(id)),
    { enabled: !!user, staleTime: 30000, retry: 1, cacheTime: 60000 },
  );
}
