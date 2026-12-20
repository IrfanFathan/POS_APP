"use client";

import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Alert, Button } from "@/components/ui";
import {
  processProductImage,
  PRODUCT_IMAGE_PLACEHOLDER,
} from "@/lib/catalog/image-pipeline";

type Props = {
  imageUrl: string | null;
  imagePath: string | null;
  productName?: string;
  disabled?: boolean;
  onImageChange: (next: {
    imagePath: string | null;
    imageUrl: string | null;
  }) => void;
  onUploadingChange?: (uploading: boolean) => void;
};

type UploadResponse = {
  imagePath?: string;
  signedUrl?: string | null;
  error?: string;
};

export function ProductImagePicker({
  imageUrl,
  imagePath,
  productName = "Product",
  disabled = false,
  onImageChange,
  onUploadingChange,
}: Props) {
  const headingId = useId();
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const uploadingRef = useRef(false);

  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const hasValidImage = Boolean(imageUrl && failedUrl !== imageUrl);
  const displaySrc = hasValidImage ? imageUrl! : PRODUCT_IMAGE_PLACEHOLDER;
  const isBusy = disabled || uploading;

  async function handleFileSelected(file: File | undefined) {
    if (!file || uploadingRef.current) return;
    uploadingRef.current = true;
    setUploading(true);
    onUploadingChange?.(true);
    setErrorMessage(null);

    try {
      const webpFile = await processProductImage(file);
      const formData = new FormData();
      formData.append("file", webpFile);

      const response = await fetch("/api/products/image", {
        method: "POST",
        body: formData,
      });
      const body = (await response.json().catch(() => ({}))) as UploadResponse;

      if (!response.ok || !body.imagePath) {
        setErrorMessage(body.error ?? "Could not upload image. Try again.");
        return;
      }

      setFailedUrl(null);
      onImageChange({
        imagePath: body.imagePath,
        imageUrl: body.signedUrl ?? null,
      });
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Could not process image. Try again.",
      );
    } finally {
      uploadingRef.current = false;
      setUploading(false);
      onUploadingChange?.(false);
      if (cameraInputRef.current) cameraInputRef.current.value = "";
      if (galleryInputRef.current) galleryInputRef.current.value = "";
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-sm rounded-card border border-outline-variant bg-surface p-md"
    >
      <div className="flex flex-wrap items-center gap-md">
        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-card border border-outline-variant bg-surface-container">
          <img
            src={displaySrc}
            alt={hasValidImage ? productName : `${productName} placeholder`}
            width={80}
            height={80}
            loading="lazy"
            onError={() => {
              if (imageUrl) setFailedUrl(imageUrl);
            }}
            className="h-full w-full object-cover"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-sm">
          <div>
            <span id={headingId} className="text-label-lg text-on-surface">
              Product photo
            </span>
            <p className="text-label-sm text-on-surface-variant">
              Auto-resized to 400px WebP (under 100 KB)
            </p>
          </div>

          <div className="flex flex-wrap gap-sm">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              aria-label="Take product photo with camera"
              className="sr-only"
              tabIndex={-1}
              disabled={isBusy}
              onChange={(event) =>
                void handleFileSelected(event.target.files?.[0])
              }
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              aria-label="Choose product photo from gallery"
              className="sr-only"
              tabIndex={-1}
              disabled={isBusy}
              onChange={(event) =>
                void handleFileSelected(event.target.files?.[0])
              }
            />

            <Button
              type="button"
              variant="outlined"
              disabled={isBusy}
              isLoading={uploading}
              loadingText="Uploading..."
              leftIcon={
                <Camera
                  className={isBusy ? "h-4 w-4" : "h-4 w-4 text-primary"}
                  aria-hidden="true"
                />
              }
              onClick={() => cameraInputRef.current?.click()}
            >
              Camera
            </Button>

            <Button
              type="button"
              variant="outlined"
              disabled={isBusy}
              leftIcon={
                <ImagePlus
                  className={isBusy ? "h-4 w-4" : "h-4 w-4 text-primary"}
                  aria-hidden="true"
                />
              }
              onClick={() => galleryInputRef.current?.click()}
            >
              Gallery
            </Button>

            {imagePath && (
              <Button
                type="button"
                variant="outlined"
                disabled={isBusy}
                leftIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
                onClick={() => {
                  setFailedUrl(null);
                  setErrorMessage(null);
                  onImageChange({ imagePath: null, imageUrl: null });
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>

      {uploading && (
        <p role="status" className="text-label-md text-on-surface-variant">
          Resizing and uploading image...
        </p>
      )}
      {errorMessage && <Alert variant="danger">{errorMessage}</Alert>}
    </section>
  );
}
