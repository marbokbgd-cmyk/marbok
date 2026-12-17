
export function identity(item) {
  const id = item?.productId || item?._id;
  return id ? "id:" + id : JSON.stringify([item?.productKey, item?.name?.trim()]);
}

// A legacy line has no catalog id. Never choose a sibling by SKU alone.
export function resolveVariant(products, item) {
  if (!item?.productKey) return undefined;
  const id = item.productId || item._id;
  const matches = products.filter(p => p.productKey === item.productKey &&
    (id ? p._id === id : p.name?.trim() === item.name?.trim()));
  return matches.length === 1 ? matches[0] : undefined;
}

export function detailsFor(info, item) {
  return info.get(identity(item)) ?? info.get(item.productKey);
}

