"use client";

import { Check, ChevronRight, History, Lock, Plus, Tag } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { ProductImagePicker } from "@/components/catalog/ProductImagePicker";
import { QuickOptionListEditor } from "@/components/catalog/QuickOptionsEditor";
import {
  Alert,
  BottomSheet,
  Button,
  Chip,
  Dialog,
  ErrorRetry,
  SegmentedControl,
  Switch,
  TextField,
} from "@/components/ui";
import type { CategorySummary, ProductSummary } from "@/lib/catalog/queries";
import {
  normalizeVariants,
  paiseToRupeeInput,
  parseRupeesToPaise,
  type StoreQuickDefaults,
} from "@/lib/catalog/validation";
import {
  formatGrams,
  formatPaise,
  formatRate,
  type PricingBasis,
  type ProductUnit,
} from "@/lib/format";
import {
  STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
  STORE_DEFAULT_QUICK_COUNTS,
  STORE_DEFAULT_QUICK_WEIGHTS_G,
} from "@/lib/store/validation";

const PRESET_VARIANTS = [
  "Skin on",
  "Skinless",
  "Curry cut",
  "Whole",
  "Boneless",
  "Cleaned",
] as const;

/**
 * Merges preset and product variants case-insensitively while preserving
 * canonical casing from saved/current variants (e.g. "Curry Cut" over "Curry cut").
 */
function buildVariantOptions(
  presets: readonly string[],
  savedVariants: string[],
  currentVariants: string[],
): string[] {
  const canonicalByKey = new Map<string, string>();
  for (const raw of savedVariants) {
    const trimmed = raw.trim();
    if (trimmed) canonicalByKey.set(trimmed.toLowerCase(), trimmed);
  }
  for (const raw of currentVariants) {
    const trimmed = raw.trim();
    if (trimmed) canonicalByKey.set(trimmed.toLowerCase(), trimmed);
  }

  const deduped = new Map<string, string>();
  for (const raw of [...presets, ...currentVariants]) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!deduped.has(key)) {
      deduped.set(key, canonicalByKey.get(key) ?? trimmed);
    }
  }
  return Array.from(deduped.values());
}

type Props = {
  mode: "create" | "edit";
  categories: CategorySummary[];
  initialProduct?: ProductSummary;
  storeQuickDefaults?: StoreQuickDefaults;
  canEditPrice: boolean;
};

type SaveProductResponse = {
  product?: { id: string; pricePaise: number };
  error?: string;
};

export function ProductEditForm({
  mode,
  categories,
  initialProduct,
  storeQuickDefaults,
  canEditPrice,
}: Props) {
  const effectiveStoreDefaults: StoreQuickDefaults = {
    quickWeightsG: storeQuickDefaults?.quickWeightsG ?? [
      ...STORE_DEFAULT_QUICK_WEIGHTS_G,
    ],
    quickAmountsPaise: storeQuickDefaults?.quickAmountsPaise ?? [
      ...STORE_DEFAULT_QUICK_AMOUNTS_PAISE,
    ],
    quickCounts: storeQuickDefaults?.quickCounts ?? [
      ...STORE_DEFAULT_QUICK_COUNTS,
    ],
  };
  const router = useRouter();
  const categorySelectId = useId();
  const categoryErrorId = `${categorySelectId}-error`;
  const variantsLabelId = useId();
  const variantInputId = useId();
  const savingRef = useRef(false);
  const lastAttemptedPriceRef = useRef<number | undefined>(undefined);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const categorySelectRef = useRef<HTMLSelectElement>(null);
  const priceInputRef = useRef<HTMLInputElement>(null);
  const saveAlertRef = useRef<HTMLDivElement>(null);

  const [name, setName] = useState(initialProduct?.name ?? "");
  const [categoryId, setCategoryId] = useState(
    initialProduct?.categoryId ?? categories[0]?.id ?? "",
  );
  const [unit, setUnit] = useState<ProductUnit>(initialProduct?.unit ?? "kg");
  const [useStoreQuickDefaults, setUseStoreQuickDefaults] = useState<boolean>(
    initialProduct?.useStoreQuickDefaults ?? true,
  );
  const [quickWeightsG, setQuickWeightsG] = useState<number[]>(
    () =>
      initialProduct?.quickWeightsG ?? effectiveStoreDefaults.quickWeightsG,
  );
  const [quickAmountsPaise, setQuickAmountsPaise] = useState<number[]>(
    () =>
      initialProduct?.quickAmountsPaise ??
      effectiveStoreDefaults.quickAmountsPaise,
  );
  const [quickCounts, setQuickCounts] = useState<number[]>(
    () => initialProduct?.quickCounts ?? effectiveStoreDefaults.quickCounts,
  );
  const [confirmClearQuickOpen, setConfirmClearQuickOpen] = useState(false);
  const [priceInput, setPriceInput] = useState(
    initialProduct ? paiseToRupeeInput(initialProduct.pricePaise) : "",
  );
  const [savedPricePaise, setSavedPricePaise] = useState(
    initialProduct?.pricePaise ?? 0,
  );
  const [variants, setVariants] = useState<string[]>(
    initialProduct?.variants ?? [],
  );
  const [customVariant, setCustomVariant] = useState("");
  const [imagePath, setImagePath] = useState<string | null>(
    initialProduct?.imagePath ?? null,
  );
  const [imageUrl, setImageUrl] = useState<string | null>(
    initialProduct?.imageUrl ?? null,
  );
  const [imageUploading, setImageUploading] = useState(false);
  const [pricingBasis, setPricingBasis] = useState<
    "inherit" | PricingBasis
  >(initialProduct?.pricingBasis ?? "inherit");
  const [isActive, setIsActive] = useState(initialProduct?.isActive ?? true);

  const [nameError, setNameError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [priceError, setPriceError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmPriceOpen, setConfirmPriceOpen] = useState(false);
  const [pendingPricePaise, setPendingPricePaise] = useState<number | null>(
    null,
  );

  useEffect(() => {
    if (saveMessage) {
      saveAlertRef.current?.focus();
    }
  }, [saveMessage]);

  const allVariantOptions = buildVariantOptions(
    PRESET_VARIANTS,
    initialProduct?.variants ?? [],
    variants,
  );

  function toggleVariant(variant: string) {
    setVariants((prev) =>
      prev.some((item) => item.toLowerCase() === variant.toLowerCase())
        ? prev.filter((item) => item.toLowerCase() !== variant.toLowerCase())
        : [...prev, variant],
    );
  }

  function handleAddCustomVariant() {
    const trimmed = customVariant.trim();
    if (!trimmed) return;
    setVariants((prev) => normalizeVariants([...prev, trimmed]));
    setCustomVariant("");
  }

  function clearErrors() {
    setNameError(null);
    setCategoryError(null);
    setPriceError(null);
    setSaveError(null);
    setCanRetry(false);
  }

  function closePriceConfirmSheet() {
    if (saving) return;
    setConfirmPriceOpen(false);
    setPendingPricePaise(null);
    setSaveError(null);
    setCanRetry(false);
  }

  async function executeSave(pricePaiseToSend?: number) {
    if (savingRef.current || imageUploading) return;

    lastAttemptedPriceRef.current = pricePaiseToSend;
    savingRef.current = true;
    setSaving(true);
    setSaveError(null);
    setCanRetry(false);
    setSaveMessage(null);

    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        categoryId,
        variants: normalizeVariants(variants),
        imagePath,
        pricingBasis: pricingBasis === "inherit" ? null : pricingBasis,
        isActive,
        useStoreQuickDefaults,
        quickWeightsG:
          useStoreQuickDefaults || unit !== "kg" ? null : quickWeightsG,
        quickAmountsPaise:
          useStoreQuickDefaults || unit !== "kg" ? null : quickAmountsPaise,
        quickCounts:
          useStoreQuickDefaults || unit === "kg" ? null : quickCounts,
      };

      // Only include unit/pricePaise when caller has edit_price permission
      if (canEditPrice) {
        payload.unit = unit;
        if (pricePaiseToSend !== undefined) {
          payload.pricePaise = pricePaiseToSend;
        }
      }

      const url =
        mode === "create"
          ? "/api/products"
          : `/api/products/${initialProduct!.id}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as SaveProductResponse;

      if (!response.ok || !body.product) {
        setSaveError(body.error ?? "Could not save product. Try again.");
        setCanRetry(response.ok || response.status >= 500);
        return;
      }

      setConfirmPriceOpen(false);
      setPendingPricePaise(null);

      if (mode === "create") {
        router.push("/products");
        router.refresh();
        return;
      }

      const priceWasChanged =
        pricePaiseToSend !== undefined && pricePaiseToSend !== savedPricePaise;
      setSavedPricePaise(body.product.pricePaise);
      setPriceInput(paiseToRupeeInput(body.product.pricePaise));
      setSaveMessage(
        priceWasChanged
          ? "Product and price updated. History recorded."
          : "Product saved.",
      );
      router.refresh();
    } catch {
      setSaveError("Network error. Could not save product.");
      setCanRetry(true);
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  function handleFormSubmit() {
    clearErrors();
    setSaveMessage(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError("Enter product name.");
      nameInputRef.current?.focus();
      return;
    }

    if (!categoryId) {
      setCategoryError("Choose a category.");
      categorySelectRef.current?.focus();
      return;
    }

    let parsedPrice: number | undefined;
    if (canEditPrice) {
      const paise = parseRupeesToPaise(priceInput);
      if (paise === null) {
        setPriceError("Enter a valid price in rupees (up to 2 decimals).");
        priceInputRef.current?.focus();
        return;
      }
      parsedPrice = paise;
    }

    // Editing an existing product's price ALWAYS goes through confirmation sheet
    if (
      mode === "edit" &&
      canEditPrice &&
      parsedPrice !== undefined &&
      parsedPrice !== savedPricePaise
    ) {
      setPendingPricePaise(parsedPrice);
      setConfirmPriceOpen(true);
      return;
    }

    void executeSave(parsedPrice);
  }

  const isFormBusy = saving || imageUploading;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        handleFormSubmit();
      }}
      className="mx-auto flex w-full max-w-2xl flex-col gap-md"
    >
      {saveMessage && (
        <div
          ref={saveAlertRef}
          tabIndex={-1}
          className="scroll-mt-20 rounded-card focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <Alert variant="success">{saveMessage}</Alert>
        </div>
      )}

      {saveError &&
        !confirmPriceOpen &&
        (canRetry ? (
          <ErrorRetry
            message={saveError}
            isRetrying={saving}
            onRetry={() => void executeSave(lastAttemptedPriceRef.current)}
          />
        ) : (
          <Alert variant="danger">{saveError}</Alert>
        ))}

      <ProductImagePicker
        imageUrl={imageUrl}
        imagePath={imagePath}
        productName={name.trim() || "Product"}
        disabled={saving}
        onImageChange={(next) => {
          setImagePath(next.imagePath);
          setImageUrl(next.imageUrl);
        }}
        onUploadingChange={setImageUploading}
      />

      <section className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <TextField
          ref={nameInputRef}
          label="Product name"
          name="productName"
          placeholder="e.g. Broiler Chicken"
          value={name}
          error={nameError ?? undefined}
          onChange={(event) => {
            setName(event.target.value);
            if (nameError) setNameError(null);
            if (saveError) setSaveError(null);
          }}
          disabled={saving}
          className="malayalam-text"
        />

        <div className="flex flex-col gap-xs">
          <label
            htmlFor={categorySelectId}
            className="text-label-lg text-on-surface"
          >
            Category
          </label>
          <select
            ref={categorySelectRef}
            id={categorySelectId}
            value={categoryId}
            aria-invalid={categoryError ? true : undefined}
            aria-describedby={categoryError ? categoryErrorId : undefined}
            onChange={(event) => {
              setCategoryId(event.target.value);
              if (categoryError) setCategoryError(null);
              if (saveError) setSaveError(null);
            }}
            disabled={saving || categories.length === 0}
            className="min-h-touch-min w-full rounded-button border border-outline bg-surface px-md py-sm text-body-lg text-on-surface malayalam-text transition-colors duration-state-change focus:border-on-surface disabled:bg-surface-container-high disabled:text-on-surface-variant"
          >
            {categories.length === 0 && (
              <option value="">No categories available</option>
            )}
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
          {categoryError && (
            <p
              id={categoryErrorId}
              role="alert"
              className="text-label-md text-danger"
            >
              {categoryError}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-xs">
          <span className="text-label-lg text-on-surface">Selling unit</span>
          <SegmentedControl
            label="Selling unit"
            value={unit}
            onChange={setUnit}
            options={[
              { value: "kg", label: "kg", disabled: saving || !canEditPrice },
              {
                value: "piece",
                label: "piece",
                disabled: saving || !canEditPrice,
              },
              {
                value: "pack",
                label: "pack",
                disabled: saving || !canEditPrice,
              },
            ]}
          />
          {!canEditPrice && (
            <p className="text-label-md text-on-surface-variant">
              Ask the owner to change selling unit or price.
            </p>
          )}
        </div>

        <div className="flex flex-col gap-xs">
          <span className="text-label-lg text-on-surface">
            Open order pricing basis
          </span>
          <SegmentedControl
            label="Open order pricing basis"
            value={pricingBasis}
            onChange={setPricingBasis}
            options={[
              { value: "inherit", label: "Store default", disabled: saving },
              { value: "final_weight", label: "Final wt", disabled: saving },
              { value: "live_weight", label: "Live wt", disabled: saving },
            ]}
          />
          <p className="text-label-sm text-on-surface-variant">
            Final wt recalculates total after dressing; Live wt bills on initial
            bird weight.
          </p>
        </div>
      </section>

      {/* Price section — read-only lock state when !canEditPrice */}
      <section className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex items-center justify-between gap-sm">
          <span className="text-label-lg text-on-surface">Selling price</span>
          <span className="text-label-md text-on-surface-variant">
            per {unit}
          </span>
        </div>

        {canEditPrice ? (
          <TextField
            ref={priceInputRef}
            label={`Price in rupees (per ${unit})`}
            name="priceRupees"
            type="text"
            inputMode="decimal"
            placeholder="e.g. 220"
            value={priceInput}
            error={priceError ?? undefined}
            leftAdornment={<span className="text-title-md">₹</span>}
            onChange={(event) => {
              const cleaned = event.target.value.replace(/[^0-9.]/g, "");
              setPriceInput(cleaned);
              if (priceError) setPriceError(null);
              if (saveError) setSaveError(null);
            }}
            disabled={saving}
            className="text-headline-md font-bold tabular-nums"
          />
        ) : (
          <TextField
            label={`Price in rupees (per ${unit})`}
            name="priceRupeesReadOnly"
            readOnly
            value={paiseToRupeeInput(savedPricePaise)}
            hint="Ask the owner to change prices"
            leftAdornment={<span className="text-title-md">₹</span>}
            rightAdornment={
              <Lock
                className="h-5 w-5 text-on-surface-variant"
                aria-hidden="true"
              />
            }
            className="text-headline-md font-bold tabular-nums"
          />
        )}
      </section>

      {/* Variants chips + custom variant adder */}
      <section className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <span id={variantsLabelId} className="text-label-lg text-on-surface">
          Variants / cutting options
        </span>
        <div
          role="group"
          aria-labelledby={variantsLabelId}
          className="flex flex-wrap gap-sm"
        >
          {allVariantOptions.map((option) => (
            <Chip
              key={option}
              disabled={saving}
              selected={variants.some(
                (item) => item.toLowerCase() === option.toLowerCase(),
              )}
              onClick={() => toggleVariant(option)}
            >
              {option}
            </Chip>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-sm pt-xs">
          <div className="min-w-0 flex-1 basis-[140px]">
            <TextField
              id={variantInputId}
              label="Add custom variant"
              name="customVariant"
              placeholder="e.g. Biriyani cut"
              value={customVariant}
              onChange={(event) => setCustomVariant(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleAddCustomVariant();
                }
              }}
              disabled={saving}
            />
          </div>
          <Button
            type="button"
            variant="outlined"
            disabled={saving || !customVariant.trim()}
            leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onClick={handleAddCustomVariant}
          >
            Add
          </Button>
        </div>
      </section>

      {/* Quick options override */}
      <section className="flex flex-col gap-md rounded-card border border-hairline-soft bg-surface p-md shadow-sm">
        <div className="flex flex-col gap-1">
          <h2 className="text-title-md text-on-surface">Quick options</h2>
          <p className="text-body-md text-on-surface-variant">
            Customize one-tap weight, amount, or count chips on the Sale keypad.
          </p>
        </div>

        <Switch
          label="Use store defaults"
          description="Turn off to set custom quick buttons or hide chips for this product"
          checked={useStoreQuickDefaults}
          disabled={saving}
          onCheckedChange={(checked) => {
            if (!checked) {
              setUseStoreQuickDefaults(false);
              return;
            }
            const hasSavedCustom =
              initialProduct?.useStoreQuickDefaults === false ||
              (unit === "kg"
                ? quickWeightsG.join(",") !==
                    effectiveStoreDefaults.quickWeightsG.join(",") ||
                  quickAmountsPaise.join(",") !==
                    effectiveStoreDefaults.quickAmountsPaise.join(",")
                : quickCounts.join(",") !==
                  effectiveStoreDefaults.quickCounts.join(","));
            if (hasSavedCustom) {
              setConfirmClearQuickOpen(true);
            } else {
              setUseStoreQuickDefaults(true);
            }
          }}
        />

        {useStoreQuickDefaults ? (
          <div className="flex flex-col gap-xs rounded-card border border-outline-variant bg-surface-container-low p-md">
            <span className="text-label-sm text-on-surface-variant">
              Using shop defaults
            </span>
            {unit === "kg" ? (
              <ul
                aria-label="Shop default quick options"
                className="flex flex-wrap gap-xs text-label-md text-on-surface tabular-nums"
              >
                {effectiveStoreDefaults.quickWeightsG.map((g) => (
                  <li
                    key={`def-w-${g}`}
                    className="inline-flex min-h-[36px] items-center rounded-chip border border-outline-variant bg-surface px-md"
                  >
                    {formatGrams(g)}
                  </li>
                ))}
                {effectiveStoreDefaults.quickAmountsPaise.map((p) => (
                  <li
                    key={`def-a-${p}`}
                    className="inline-flex min-h-[36px] items-center rounded-chip border border-outline-variant bg-surface px-md"
                  >
                    {formatPaise(p)}
                  </li>
                ))}
              </ul>
            ) : (
              <ul
                aria-label="Shop default quick options"
                className="flex flex-wrap gap-xs text-label-md text-on-surface tabular-nums"
              >
                {effectiveStoreDefaults.quickCounts.map((c) => (
                  <li
                    key={`def-c-${c}`}
                    className="inline-flex min-h-[36px] items-center rounded-chip border border-outline-variant bg-surface px-md"
                  >
                    {`${c} ${unit}`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : unit === "kg" ? (
          <div className="flex flex-col gap-md">
            <QuickOptionListEditor
              kind="weight"
              title="Custom quick weights"
              values={quickWeightsG}
              allowEmpty
              disabled={saving}
              onChange={setQuickWeightsG}
            />
            <QuickOptionListEditor
              kind="amount"
              title="Custom quick amounts"
              values={quickAmountsPaise}
              allowEmpty
              disabled={saving}
              onChange={setQuickAmountsPaise}
            />
          </div>
        ) : (
          <QuickOptionListEditor
            kind="count"
            title={`Custom quick counts (${unit})`}
            values={quickCounts}
            allowEmpty
            unitSuffix={unit}
            disabled={saving}
            onChange={setQuickCounts}
          />
        )}
      </section>

      {/* Active switch & Price history link */}
      <section className="divide-y divide-hairline-soft rounded-card border border-hairline-soft bg-surface shadow-sm">
        <div className="p-md">
          <Switch
            label="Show on Sale screen"
            description="Turn off to hide from cashiers without deleting"
            checked={isActive}
            disabled={saving}
            onCheckedChange={setIsActive}
          />
        </div>

        {mode === "edit" && initialProduct && (
          <Link
            href={`/products/${initialProduct.id}/history`}
            className="flex min-h-[60px] items-center justify-between px-md py-sm text-primary transition-colors duration-state-change last:rounded-b-card hover:bg-surface-container-low"
          >
            <span className="flex items-center gap-sm text-title-md">
              <History className="h-5 w-5" aria-hidden="true" />
              <span>Price history</span>
            </span>
            <ChevronRight
              className="h-5 w-5 text-on-surface-variant"
              aria-hidden="true"
            />
          </Link>
        )}
      </section>

      <Button
        type="submit"
        variant="commit"
        size="lg"
        fullWidth
        disabled={imageUploading}
        isLoading={saving}
        loadingText="Saving..."
        disabledHint={
          imageUploading ? "Wait for photo upload to finish" : undefined
        }
        leftIcon={<Check className="h-5 w-5" aria-hidden="true" />}
      >
        {mode === "create" ? "Add product" : "Save"}
      </Button>

      {/* Price Change Confirmation Bottom Sheet */}
      <BottomSheet
        isOpen={confirmPriceOpen && pendingPricePaise !== null}
        onClose={closePriceConfirmSheet}
        disableClose={saving}
        title={
          pendingPricePaise !== null
            ? `Change price from ${formatRate(savedPricePaise, unit)} to ${formatRate(pendingPricePaise, unit)}?`
            : "Confirm price change"
        }
        subtitle="New price applies to future sales only. Past sales stay unchanged."
        closeOnBackdropClick={!saving}
        headerExtra={
          <span
            aria-hidden="true"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-success-container text-on-success-container"
          >
            <Tag className="h-5 w-5" />
          </span>
        }
        footer={
          <div className="grid w-full grid-cols-1 gap-sm min-[400px]:grid-cols-2">
            <Button
              type="button"
              variant="outlined"
              size="lg"
              disabled={saving}
              onClick={closePriceConfirmSheet}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="commit"
              size="lg"
              disabled={isFormBusy}
              isLoading={saving}
              loadingText="Updating..."
              onClick={() => {
                if (pendingPricePaise !== null) {
                  void executeSave(pendingPricePaise);
                }
              }}
            >
              Confirm price
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-md">
          {saveError &&
            (canRetry ? (
              <ErrorRetry
                message={saveError}
                isRetrying={saving}
                onRetry={() => {
                  if (pendingPricePaise !== null) {
                    void executeSave(pendingPricePaise);
                  }
                }}
              />
            ) : (
              <Alert variant="danger">{saveError}</Alert>
            ))}

          <div className="flex flex-wrap items-center justify-center gap-md rounded-card border border-outline-variant bg-surface-container-low p-lg tabular-nums">
            <span className="text-title-lg text-on-surface-variant line-through">
              <span className="sr-only">Old price: </span>
              {formatRate(savedPricePaise, unit)}
            </span>
            <span aria-hidden="true" className="text-on-surface-variant">
              →
            </span>
            <span className="text-headline-md text-success">
              <span className="sr-only">New price: </span>
              {pendingPricePaise !== null
                ? formatRate(pendingPricePaise, unit)
                : ""}
            </span>
          </div>
        </div>
      </BottomSheet>

      <Dialog
        isOpen={confirmClearQuickOpen}
        onClose={() => setConfirmClearQuickOpen(false)}
        title="Clear custom quick options?"
        description="Turning 'Use store defaults' on will clear this product's custom quick options and revert to the shop's defaults."
        footer={
          <div className="flex w-full flex-col-reverse gap-sm sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outlined"
              onClick={() => setConfirmClearQuickOpen(false)}
            >
              Keep custom
            </Button>
            <Button
              type="button"
              variant="commit"
              onClick={() => {
                setUseStoreQuickDefaults(true);
                setQuickWeightsG(effectiveStoreDefaults.quickWeightsG);
                setQuickAmountsPaise(effectiveStoreDefaults.quickAmountsPaise);
                setQuickCounts(effectiveStoreDefaults.quickCounts);
                setConfirmClearQuickOpen(false);
              }}
            >
              Clear &amp; use store defaults
            </Button>
          </div>
        }
      />
    </form>
  );
}
