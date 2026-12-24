import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCT_IMAGE_PLACEHOLDER } from "@/lib/catalog/image-pipeline";

const mockProcessProductImage = vi.fn();

vi.mock("@/lib/catalog/image-pipeline", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/catalog/image-pipeline")>();
  return {
    ...actual,
    processProductImage: (...args: unknown[]) => mockProcessProductImage(...args),
  };
});

import { ProductImagePicker } from "./ProductImagePicker";

describe("ProductImagePicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
  });

  it("shows placeholder when imageUrl is missing and uploads converted WebP", async () => {
    const user = userEvent.setup();
    const onImageChange = vi.fn();

    const convertedFile = new File(["webp"], "product.webp", {
      type: "image/webp",
    });
    mockProcessProductImage.mockResolvedValueOnce(convertedFile);

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          imagePath: "store-1/abc.webp",
          signedUrl: "https://local.test/signed/abc.webp",
        }),
        { status: 201, headers: { "content-type": "application/json" } },
      ),
    );

    render(
      <ProductImagePicker
        imageUrl={null}
        imagePath={null}
        productName="Broiler Chicken"
        onImageChange={onImageChange}
      />,
    );

    expect(screen.getByRole("img")).toHaveAttribute(
      "src",
      PRODUCT_IMAGE_PLACEHOLDER,
    );
    expect(
      screen.getByText("Resized automatically for fast loading"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/400px WebP/i)).not.toBeInTheDocument();

    const fileInput = screen.getByLabelText("Choose product photo from gallery");
    const rawFile = new File(["raw"], "chicken.jpg", { type: "image/jpeg" });
    await user.upload(fileInput, rawFile);

    await waitFor(() => {
      expect(onImageChange).toHaveBeenCalledWith({
        imagePath: "store-1/abc.webp",
        imageUrl: "https://local.test/signed/abc.webp",
      });
    });
  });

  it("surfaces error alert when processing fails and supports removing photo", async () => {
    const user = userEvent.setup();
    const onImageChange = vi.fn();

    mockProcessProductImage.mockRejectedValueOnce(
      new Error("Could not compress image under 100 KB. Try another photo."),
    );

    render(
      <ProductImagePicker
        imageUrl="https://local.test/signed/existing.webp"
        imagePath="store-1/existing.webp"
        productName="Broiler Chicken"
        onImageChange={onImageChange}
      />,
    );

    const fileInput = screen.getByLabelText("Choose product photo from gallery");
    await user.upload(
      fileInput,
      new File(["huge"], "huge.png", { type: "image/png" }),
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not compress image under 100 KB. Try another photo.",
      );
    });

    await user.click(screen.getByRole("button", { name: "Remove" }));
    expect(onImageChange).toHaveBeenCalledWith({
      imagePath: null,
      imageUrl: null,
    });
  });
});

