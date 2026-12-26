"use client";

import {
  ArrowDown,
  ArrowUp,
  FolderPlus,
  Pencil,
  Tag,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  Alert,
  BottomSheet,
  Button,
  Dialog,
  EmptyState,
  ErrorRetry,
  Switch,
  TextField,
} from "@/components/ui";
import type { CategorySummary } from "@/lib/catalog/queries";

type Props = {
  initialCategories: CategorySummary[];
  initialError: string | null;
};

type CategoryApiResponse = {
  category?: CategorySummary;
  error?: string;
};

export function CategoryManagerClient({
  initialCategories,
  initialError,
}: Props) {
  const router = useRouter();
  const formId = useId();
  const nameInputRef = useRef<HTMLInputElement>(null);
  const busyRef = useRef(false);
  const retryActionRef = useRef<(() => Promise<void>) | null>(null);
  const moveButtonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const pendingMoveFocusRef = useRef<{
    categoryId: string;
    prefer: "up" | "down";
  } | null>(null);

  const initialSig = useMemo(
    () => JSON.stringify(initialCategories),
    [initialCategories],
  );

  const [overrideList, setOverrideList] = useState<{
    forSig: string;
    items: CategorySummary[];
  } | null>(null);

  const categories = useMemo(() => {
    if (overrideList && overrideList.forSig === initialSig) {
      return overrideList.items;
    }
    return initialCategories;
  }, [initialCategories, initialSig, overrideList]);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingCategory, setEditingCategory] =
    useState<CategorySummary | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryActive, setCategoryActive] = useState(true);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [canRetryBanner, setCanRetryBanner] = useState(false);
  const [reordering, setReordering] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<CategorySummary | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [blockedTarget, setBlockedTarget] = useState<CategorySummary | null>(
    null,
  );

  // Restore keyboard focus to the moved category's Move button after reordering finishes
  useEffect(() => {
    const pending = pendingMoveFocusRef.current;
    if (!reordering && pending) {
      const idx = categories.findIndex((c) => c.id === pending.categoryId);
      const fallbackDir =
        pending.prefer === "up" && idx === 0
          ? "down"
          : pending.prefer === "down" && idx === categories.length - 1
            ? "up"
            : pending.prefer;
      moveButtonRefs.current[`${pending.categoryId}-${fallbackDir}`]?.focus();
      pendingMoveFocusRef.current = null;
    }
  }, [reordering, categories]);

  function setCategoriesLocal(next: CategorySummary[]) {
    setOverrideList({ forSig: initialSig, items: next });
  }

  function openAddSheet() {
    setEditingCategory(null);
    setCategoryName("");
    setCategoryActive(true);
    setNameError(null);
    setFormError(null);
    setBannerError(null);
    setBannerSuccess(null);
    retryActionRef.current = null;
    setSheetOpen(true);
  }

  function openEditSheet(category: CategorySummary) {
    setEditingCategory(category);
    setCategoryName(category.name);
    setCategoryActive(category.isActive);
    setNameError(null);
    setFormError(null);
    setBannerError(null);
    setBannerSuccess(null);
    retryActionRef.current = null;
    setSheetOpen(true);
  }

  async function handleSaveCategory() {
    if (busyRef.current) return;
    const trimmed = categoryName.trim();
    setNameError(null);
    setFormError(null);

    if (!trimmed) {
      setNameError("Enter category name.");
      nameInputRef.current?.focus();
      return;
    }

    busyRef.current = true;
    setSaving(true);
    try {
      const url = editingCategory
        ? `/api/categories/${editingCategory.id}`
        : "/api/categories";
      const method = editingCategory ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: trimmed,
          isActive: categoryActive,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as CategoryApiResponse;

      if (!response.ok || !body.category) {
        const msg = body.error ?? "Could not save category. Try again.";
        if (response.status === 409) {
          setNameError(msg);
          nameInputRef.current?.focus();
        } else {
          setFormError(msg);
        }
        return;
      }

      const saved = body.category;
      if (editingCategory) {
        setCategoriesLocal(
          categories.map((cat) =>
            cat.id === saved.id
              ? { ...cat, name: saved.name, isActive: saved.isActive }
              : cat,
          ),
        );
        setBannerSuccess(`Updated "${saved.name}".`);
      } else {
        setCategoriesLocal([...categories, saved]);
        setBannerSuccess(`Added "${saved.name}".`);
      }
      setSheetOpen(false);
      router.refresh();
    } catch {
      setFormError("Network error. Could not save category.");
    } finally {
      busyRef.current = false;
      setSaving(false);
    }
  }

  async function handleToggleActive(category: CategorySummary, nextActive: boolean) {
    if (busyRef.current) return;
    busyRef.current = true;
    setTogglingId(category.id);
    setBannerError(null);
    setBannerSuccess(null);
    setCanRetryBanner(false);
    retryActionRef.current = null;

    try {
      const response = await fetch(`/api/categories/${category.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ isActive: nextActive }),
      });
      const body = (await response.json().catch(() => ({}))) as CategoryApiResponse;
      if (!response.ok) {
        setBannerError(body.error ?? "Could not update category. Try again.");
        setCanRetryBanner(response.status >= 500);
        retryActionRef.current = () => handleToggleActive(category, nextActive);
        return;
      }
      setCategoriesLocal(
        categories.map((cat) =>
          cat.id === category.id ? { ...cat, isActive: nextActive } : cat,
        ),
      );
      router.refresh();
    } catch {
      setBannerError("Network error. Could not update category.");
      setCanRetryBanner(true);
      retryActionRef.current = () => handleToggleActive(category, nextActive);
    } finally {
      busyRef.current = false;
      setTogglingId(null);
    }
  }

  async function handleMove(index: number, direction: -1 | 1) {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length || busyRef.current) {
      return;
    }

    const nextList = [...categories];
    const current = nextList[index];
    const swap = nextList[targetIndex];
    if (!current || !swap) return;
    nextList[index] = swap;
    nextList[targetIndex] = current;

    pendingMoveFocusRef.current = {
      categoryId: current.id,
      prefer: direction === -1 ? "up" : "down",
    };

    busyRef.current = true;
    setReordering(true);
    setBannerError(null);
    setBannerSuccess(null);
    setCanRetryBanner(false);
    retryActionRef.current = null;

    try {
      const response = await fetch("/api/categories/reorder", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderedIds: nextList.map((cat) => cat.id) }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setBannerError(body.error ?? "Could not save order. Try again.");
        setCanRetryBanner(response.status >= 500);
        retryActionRef.current = () => handleMove(index, direction);
        return;
      }
      setCategoriesLocal(
        nextList.map((cat, idx) => ({ ...cat, sortOrder: idx })),
      );
      setBannerSuccess("Category order saved.");
      router.refresh();
    } catch {
      setBannerError("Network error. Could not save order.");
      setCanRetryBanner(true);
      retryActionRef.current = () => handleMove(index, direction);
    } finally {
      busyRef.current = false;
      setReordering(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget || busyRef.current) return;
    busyRef.current = true;
    setDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/categories/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      if (!response.ok) {
        setDeleteError(body.error ?? "Could not delete category. Try again.");
        return;
      }
      setCategoriesLocal(
        categories.filter((cat) => cat.id !== deleteTarget.id),
      );
      setBannerSuccess(`Deleted "${deleteTarget.name}".`);
      setDeleteTarget(null);
      router.refresh();
    } catch {
      setDeleteError("Network error. Could not delete category.");
    } finally {
      busyRef.current = false;
      setDeleting(false);
    }
  }

  const isRowBusy = reordering || Boolean(togglingId) || deleting || saving;

  if (initialError) {
    return (
      <ErrorRetry message={initialError} onRetry={() => router.refresh()} />
    );
  }

  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <p className="text-body-md text-on-surface-variant">
          Use arrow buttons to order categories on the Sale screen.
        </p>
        <Button
          type="button"
          variant="primary"
          disabled={isRowBusy}
          onClick={openAddSheet}
          leftIcon={<FolderPlus className="h-5 w-5" aria-hidden="true" />}
        >
          Add category
        </Button>
      </div>

      {bannerSuccess && <Alert variant="success">{bannerSuccess}</Alert>}
      {bannerError &&
        (canRetryBanner ? (
          <ErrorRetry
            message={bannerError}
            isRetrying={reordering || Boolean(togglingId)}
            onRetry={() => {
              const fn = retryActionRef.current;
              setBannerError(null);
              setCanRetryBanner(false);
              if (fn) void fn();
            }}
          />
        ) : (
          <Alert variant="danger">{bannerError}</Alert>
        ))}

      {categories.length === 0 ? (
        <EmptyState
          icon={<Tag className="h-6 w-6" aria-hidden="true" />}
          title="No categories yet"
          description="Add categories like Chicken, Cuts, and Eggs to organize products."
          action={
            <Button type="button" variant="primary" onClick={openAddSheet}>
              Add category
            </Button>
          }
        />
      ) : (
        <ul className="flex flex-col gap-sm">
          {categories.map((category, index) => {
            const isFirst = index === 0;
            const isLast = index === categories.length - 1;
            return (
              <li
                key={category.id}
                className="flex flex-col gap-sm rounded-card border border-hairline-soft bg-surface p-md shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-sm">
                  <div className="min-w-0 flex-1 basis-[140px]">
                    <p className="text-title-md text-on-surface malayalam-text">
                      {category.name}
                    </p>
                    <p className="text-label-sm text-on-surface-variant tabular-nums">
                      {category.productCount}{" "}
                      {category.productCount === 1 ? "product" : "products"}
                      {!category.isActive ? " • Hidden" : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-xs">
                    <button
                      ref={(node) => {
                        moveButtonRefs.current[`${category.id}-up`] = node;
                      }}
                      type="button"
                      aria-label={`Move ${category.name} up`}
                      aria-disabled={isFirst || isRowBusy}
                      disabled={isFirst && !reordering}
                      onClick={() => {
                        if (!isFirst && !isRowBusy) void handleMove(index, -1);
                      }}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container-high aria-disabled:text-on-surface-variant disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant"
                    >
                      <ArrowUp className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      ref={(node) => {
                        moveButtonRefs.current[`${category.id}-down`] = node;
                      }}
                      type="button"
                      aria-label={`Move ${category.name} down`}
                      aria-disabled={isLast || isRowBusy}
                      disabled={isLast && !reordering}
                      onClick={() => {
                        if (!isLast && !isRowBusy) void handleMove(index, 1);
                      }}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button border border-outline-variant bg-surface text-on-surface transition-colors duration-state-change hover:bg-surface-container aria-disabled:cursor-not-allowed aria-disabled:bg-surface-container-high aria-disabled:text-on-surface-variant disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant"
                    >
                      <ArrowDown className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Edit ${category.name}`}
                      disabled={isRowBusy}
                      onClick={() => openEditSheet(category)}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button border border-outline-variant bg-surface text-primary transition-colors duration-state-change hover:bg-surface-container disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant"
                    >
                      <Pencil className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${category.name}`}
                      disabled={isRowBusy}
                      onClick={() => {
                        if (category.productCount > 0) {
                          setBlockedTarget(category);
                        } else {
                          setDeleteError(null);
                          setDeleteTarget(category);
                        }
                      }}
                      className="inline-flex min-h-touch-min min-w-touch-min items-center justify-center rounded-button border border-outline-variant bg-surface text-danger transition-colors duration-state-change hover:bg-danger-container/30 disabled:cursor-not-allowed disabled:bg-surface-container-high disabled:text-on-surface-variant"
                    >
                      <Trash2 className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <Switch
                  label={`Show ${category.name} on Sale`}
                  checked={category.isActive}
                  disabled={isRowBusy}
                  onCheckedChange={(checked) =>
                    void handleToggleActive(category, checked)
                  }
                />
              </li>
            );
          })}
        </ul>
      )}

      <BottomSheet
        isOpen={sheetOpen}
        onClose={() => {
          if (!saving) setSheetOpen(false);
        }}
        disableClose={saving}
        initialFocusRef={nameInputRef}
        title={editingCategory ? "Edit category" : "Add category"}
        closeOnBackdropClick={!saving}
        footer={
          <Button
            type="submit"
            form={formId}
            variant="commit"
            size="lg"
            fullWidth
            isLoading={saving}
            loadingText="Saving..."
          >
            Save
          </Button>
        }
      >
        <form
          id={formId}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void handleSaveCategory();
          }}
          className="flex flex-col gap-md"
        >
          {formError && <Alert variant="danger">{formError}</Alert>}
          <TextField
            ref={nameInputRef}
            label="Category name"
            name="categoryName"
            placeholder="e.g. Chicken, Cuts, Eggs"
            value={categoryName}
            error={nameError ?? undefined}
            onChange={(event) => {
              setCategoryName(event.target.value);
              if (nameError) setNameError(null);
              if (formError) setFormError(null);
            }}
            disabled={saving}
            className="malayalam-text"
          />
          <Switch
            label="Active on Sale screen"
            checked={categoryActive}
            disabled={saving}
            onCheckedChange={setCategoryActive}
          />
        </form>
      </BottomSheet>

      <Dialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        title={deleteTarget ? `Delete "${deleteTarget.name}"?` : "Delete category?"}
        description="This category has no products and will be removed permanently."
        closeOnBackdropClick={!deleting}
        footer={
          <div className="grid w-full grid-cols-1 gap-sm min-[400px]:grid-cols-2">
            <Button
              type="button"
              variant="outlined"
              disabled={deleting}
              onClick={() => setDeleteTarget(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="danger"
              isLoading={deleting}
              loadingText="Deleting..."
              onClick={() => void handleConfirmDelete()}
            >
              Delete
            </Button>
          </div>
        }
      >
        {deleteError && <Alert variant="danger">{deleteError}</Alert>}
      </Dialog>

      <Dialog
        isOpen={Boolean(blockedTarget)}
        onClose={() => setBlockedTarget(null)}
        title={
          blockedTarget
            ? `Cannot delete "${blockedTarget.name}"`
            : "Cannot delete category"
        }
        description={
          blockedTarget
            ? `This category still has ${blockedTarget.productCount} ${blockedTarget.productCount === 1 ? "product" : "products"}. Move or remove them before deleting it.`
            : undefined
        }
        footer={
          <Button
            type="button"
            variant="outlined"
            fullWidth
            onClick={() => setBlockedTarget(null)}
          >
            Got it
          </Button>
        }
      />
    </div>
  );
}
