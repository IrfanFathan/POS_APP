import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { validateSameOriginRequest } from "@/lib/auth/request-guard";
import { getActiveStaffContext } from "@/lib/auth/session";
import {
  isWebpMagicBytes,
  MAX_IMAGE_BYTES,
  PRODUCT_IMAGE_BUCKET,
} from "@/lib/catalog/image-pipeline";
import { createServerSupabaseClient } from "@/lib/supabase/server";

const SIGNED_URL_TTL_SECONDS = 3600;

export async function POST(request: Request) {
  const originErr = validateSameOriginRequest(request);
  if (originErr) return originErr;

  const actor = await getActiveStaffContext();
  if (!actor) {
    return NextResponse.json(
      { error: "Authentication required.", code: "UNAUTHORIZED" },
      { status: 401 },
    );
  }

  if (actor.role !== "owner" && actor.role !== "manager") {
    return NextResponse.json(
      {
        error: "Only owners or managers can upload product images.",
        code: "FORBIDDEN",
      },
      { status: 403 },
    );
  }

  // Reject oversized multipart bodies before buffering formData into memory
  const MAX_MULTIPART_BYTES = MAX_IMAGE_BYTES + 16_384;
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const contentLength = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(contentLength) && contentLength > MAX_MULTIPART_BYTES) {
      return NextResponse.json(
        { error: "Product image must be 100 KB or less.", code: "PAYLOAD_TOO_LARGE" },
        { status: 413 },
      );
    }
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Invalid upload request.", code: "BAD_REQUEST" },
      { status: 400 },
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Choose an image file to upload.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  if (file.type !== "image/webp") {
    return NextResponse.json(
      { error: "Only WebP product images are accepted.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  if (file.size === 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Product image must be 100 KB or less.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const buffer = new Uint8Array(await file.arrayBuffer());
  if (
    buffer.byteLength === 0 ||
    buffer.byteLength > MAX_IMAGE_BYTES ||
    !isWebpMagicBytes(buffer)
  ) {
    return NextResponse.json(
      { error: "Uploaded file is not a valid WebP image.", code: "VALIDATION_ERROR" },
      { status: 400 },
    );
  }

  const imagePath = `${actor.storeId}/${crypto.randomUUID()}.webp`;
  const supabase = await createServerSupabaseClient();

  const { error: uploadErr } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .upload(imagePath, buffer, {
      contentType: "image/webp",
      upsert: false,
      cacheControl: "31536000",
    });

  if (uploadErr) {
    return NextResponse.json(
      { error: "Could not upload image. Try again.", code: "SERVER_ERROR" },
      { status: 500 },
    );
  }

  const { data: signedData } = await supabase.storage
    .from(PRODUCT_IMAGE_BUCKET)
    .createSignedUrl(imagePath, SIGNED_URL_TTL_SECONDS);

  return NextResponse.json(
    {
      imagePath,
      signedUrl: signedData?.signedUrl ?? null,
    },
    { status: 201 },
  );
}

