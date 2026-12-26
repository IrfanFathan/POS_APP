import { signProductImagePaths } from "@/lib/catalog/signed-images";
import type { PricingBasis, ProductUnit } from "@/lib/format";
import { selectSchemaOrFallbackError } from "@/lib/supabase/errors";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export type CategorySummary = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
};

export type ProductSummary = {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  unit: ProductUnit;
  pricePaise: number;
  variants: string[];
  imagePath: string | null;
  imageUrl: string | null;
  pricingBasis: PricingBasis | null;
  isActive: boolean;
  useStoreQuickDefaults?: boolean;
  quickWeightsG?: number[] | null;
  quickAmountsPaise?: number[] | null;
  quickCounts?: number[] | null;
};

export type PriceHistoryEntry = {
  id: string;
  oldPricePaise: number | null;
  newPricePaise: number;
  changedByName: string;
  changedByRole: string | null;
  createdAt: string;
  isCurrent: boolean;
};

type CategoryDbRow = {
  id: string;
  name: string;
  sort_order: number;
  is_active: boolean;
};

type ProductDbRow = {
  id: string;
  category_id: string;
  name: string;
  unit: ProductUnit;
  price_paise: number;
  variants: unknown;
  image_path: string | null;
  pricing_basis: PricingBasis | null;
  is_active: boolean;
  use_store_quick_defaults?: boolean | null;
  quick_weights_g?: number[] | null;
  quick_amounts_paise?: number[] | null;
  quick_counts?: number[] | null;
};

type PriceHistoryDbRow = {
  id: string;
  old_price_paise: number | null;
  new_price_paise: number;
  created_at: string;
  staff:
    | { name: string; role: string }
    | Array<{ name: string; role: string }>
    | null;
};

function parseVariantArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string");
}

export async function getStoreCategories(storeId: string): Promise<{
  categories: CategorySummary[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [catResult, prodResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, sort_order, is_active")
      .eq("store_id", storeId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select("category_id")
      .eq("store_id", storeId),
  ]);

  if (catResult.error || prodResult.error) {
    return {
      categories: [],
      error: "Could not load categories. Try again.",
    };
  }

  const countByCategory = new Map<string, number>();
  for (const row of (prodResult.data ?? []) as Array<{ category_id: string }>) {
    countByCategory.set(
      row.category_id,
      (countByCategory.get(row.category_id) ?? 0) + 1,
    );
  }

  const categories = ((catResult.data ?? []) as CategoryDbRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    sortOrder: row.sort_order,
    isActive: row.is_active,
    productCount: countByCategory.get(row.id) ?? 0,
  }));

  return { categories, error: null };
}

export async function getStoreCatalog(storeId: string): Promise<{
  categories: CategorySummary[];
  products: ProductSummary[];
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [catResult, prodResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, sort_order, is_active")
      .eq("store_id", storeId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select(
        "id, category_id, name, unit, price_paise, variants, image_path, pricing_basis, is_active, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
      )
      .eq("store_id", storeId)
      .order("name", { ascending: true }),
  ]);

  if (catResult.error || prodResult.error) {
    return {
      categories: [],
      products: [],
      error: selectSchemaOrFallbackError(
        [catResult.error, prodResult.error],
        "Could not load products. Try again.",
      ),
    };
  }

  const catRows = (catResult.data ?? []) as CategoryDbRow[];
  const prodRows = (prodResult.data ?? []) as ProductDbRow[];

  const catNameMap = new Map<string, string>();
  const countByCategory = new Map<string, number>();

  for (const cat of catRows) {
    catNameMap.set(cat.id, cat.name);
  }
  for (const prod of prodRows) {
    countByCategory.set(
      prod.category_id,
      (countByCategory.get(prod.category_id) ?? 0) + 1,
    );
  }

  const signedUrls = await signProductImagePaths(
    supabase,
    storeId,
    prodRows.map((row) => row.image_path),
  );

  const categories: CategorySummary[] = catRows.map((cat) => ({
    id: cat.id,
    name: cat.name,
    sortOrder: cat.sort_order,
    isActive: cat.is_active,
    productCount: countByCategory.get(cat.id) ?? 0,
  }));

  const products: ProductSummary[] = prodRows.map((prod) => ({
    id: prod.id,
    categoryId: prod.category_id,
    categoryName: catNameMap.get(prod.category_id) ?? "Other",
    name: prod.name,
    unit: prod.unit,
    pricePaise: prod.price_paise,
    variants: parseVariantArray(prod.variants),
    imagePath: prod.image_path,
    imageUrl: prod.image_path ? (signedUrls.get(prod.image_path) ?? null) : null,
    pricingBasis: prod.pricing_basis ?? null,
    isActive: prod.is_active,
    useStoreQuickDefaults: prod.use_store_quick_defaults ?? true,
    quickWeightsG: prod.quick_weights_g ?? null,
    quickAmountsPaise: prod.quick_amounts_paise ?? null,
    quickCounts: prod.quick_counts ?? null,
  }));

  return { categories, products, error: null };
}

export async function getStoreProductDetail(
  storeId: string,
  productId: string,
): Promise<{
  product: ProductSummary | null;
  categories: CategorySummary[];
  notFound: boolean;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [catResult, prodResult] = await Promise.all([
    supabase
      .from("categories")
      .select("id, name, sort_order, is_active")
      .eq("store_id", storeId)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true }),
    supabase
      .from("products")
      .select(
        "id, category_id, name, unit, price_paise, variants, image_path, pricing_basis, is_active, use_store_quick_defaults, quick_weights_g, quick_amounts_paise, quick_counts",
      )
      .eq("store_id", storeId)
      .eq("id", productId)
      .maybeSingle(),
  ]);

  if (catResult.error || prodResult.error) {
    return {
      product: null,
      categories: [],
      notFound: false,
      error: selectSchemaOrFallbackError(
        [catResult.error, prodResult.error],
        "Could not load product details. Try again.",
      ),
    };
  }

  if (!prodResult.data) {
    return {
      product: null,
      categories: [],
      notFound: true,
      error: null,
    };
  }

  const catRows = (catResult.data ?? []) as CategoryDbRow[];
  const prod = prodResult.data as ProductDbRow;
  const catNameMap = new Map<string, string>();
  for (const cat of catRows) {
    catNameMap.set(cat.id, cat.name);
  }

  const signedUrls = await signProductImagePaths(supabase, storeId, [
    prod.image_path,
  ]);

  return {
    product: {
      id: prod.id,
      categoryId: prod.category_id,
      categoryName: catNameMap.get(prod.category_id) ?? "Other",
      name: prod.name,
      unit: prod.unit,
      pricePaise: prod.price_paise,
      variants: parseVariantArray(prod.variants),
      imagePath: prod.image_path,
      imageUrl: prod.image_path ? (signedUrls.get(prod.image_path) ?? null) : null,
      pricingBasis: prod.pricing_basis ?? null,
      isActive: prod.is_active,
      useStoreQuickDefaults: prod.use_store_quick_defaults ?? true,
      quickWeightsG: prod.quick_weights_g ?? null,
      quickAmountsPaise: prod.quick_amounts_paise ?? null,
      quickCounts: prod.quick_counts ?? null,
    },
    categories: catRows.map((cat) => ({
      id: cat.id,
      name: cat.name,
      sortOrder: cat.sort_order,
      isActive: cat.is_active,
      productCount: 0,
    })),
    notFound: false,
    error: null,
  };
}

function comparePriceHistoryEntries(
  a: Omit<PriceHistoryEntry, "isCurrent">,
  b: Omit<PriceHistoryEntry, "isCurrent">,
): number {
  const aIsInitial = a.oldPricePaise === null;
  const bIsInitial = b.oldPricePaise === null;
  // Initial price records represent product creation and must not outrank subsequent price changes
  // even when seeded with an equal or later timestamp.
  if (aIsInitial !== bIsInitial) {
    return aIsInitial ? 1 : -1;
  }
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  const validA = Number.isNaN(timeA) ? 0 : timeA;
  const validB = Number.isNaN(timeB) ? 0 : timeB;
  return validB - validA;
}

export async function getProductPriceHistory(
  storeId: string,
  productId: string,
): Promise<{
  product: {
    id: string;
    name: string;
    unit: ProductUnit;
    pricePaise: number;
  } | null;
  entries: PriceHistoryEntry[];
  notFound: boolean;
  error: string | null;
}> {
  const supabase = await createServerSupabaseClient();

  const [prodResult, historyResult] = await Promise.all([
    supabase
      .from("products")
      .select("id, name, unit, price_paise")
      .eq("store_id", storeId)
      .eq("id", productId)
      .maybeSingle(),
    supabase
      .from("price_history")
      .select(
        "id, old_price_paise, new_price_paise, created_at, staff(name, role)",
      )
      .eq("store_id", storeId)
      .eq("product_id", productId)
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  if (prodResult.error || historyResult.error) {
    return {
      product: null,
      entries: [],
      notFound: false,
      error: "Could not load price history. Try again.",
    };
  }

  if (!prodResult.data) {
    return {
      product: null,
      entries: [],
      notFound: true,
      error: null,
    };
  }

  const prod = prodResult.data as {
    id: string;
    name: string;
    unit: ProductUnit;
    price_paise: number;
  };
  const rows = (historyResult.data ?? []) as PriceHistoryDbRow[];

  const sorted = rows
    .map((row) => {
      const staffObj = Array.isArray(row.staff) ? row.staff[0] : row.staff;
      return {
        id: row.id,
        oldPricePaise: row.old_price_paise,
        newPricePaise: row.new_price_paise,
        changedByName: staffObj?.name ?? "System",
        changedByRole: staffObj?.role ?? null,
        createdAt: row.created_at,
      };
    })
    .sort(comparePriceHistoryEntries);

  const currentEntryId =
    sorted.find((entry) => entry.newPricePaise === prod.price_paise)?.id ??
    null;

  const entries: PriceHistoryEntry[] = sorted.map((entry) => ({
    ...entry,
    isCurrent: entry.id === currentEntryId,
  }));

  return {
    product: {
      id: prod.id,
      name: prod.name,
      unit: prod.unit,
      pricePaise: prod.price_paise,
    },
    entries,
    notFound: false,
    error: null,
  };
}

