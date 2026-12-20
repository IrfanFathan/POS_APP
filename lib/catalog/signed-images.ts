import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isStoreScopedImagePath,
  PRODUCT_IMAGE_BUCKET,
} from "@/lib/catalog/image-pipeline";

const SIGNED_URL_TTL_SECONDS = 3600;

export async function signProductImagePaths(
  supabase: SupabaseClient,
  storeId: string,
  paths: Array<string | null | undefined>,
): Promise<Map<string, string>> {
  const uniquePaths = Array.from(
    new Set(
      paths.filter((path): path is string =>
        isStoreScopedImagePath(path, storeId),
      ),
    ),
  );

  const signedMap = new Map<string, string>();
  if (uniquePaths.length === 0) {
    return signedMap;
  }

  const { data, error } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);

  if (error || !data) {
    return signedMap;
  }

  for (const entry of data) {
    if (entry.path && entry.signedUrl && !entry.error) {
      signedMap.set(entry.path, entry.signedUrl);
    }
  }

  return signedMap;
}

