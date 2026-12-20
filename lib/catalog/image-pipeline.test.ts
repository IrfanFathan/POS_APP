import { describe, expect, it } from "vitest";
import {
  computeTargetDimensions,
  isStoreScopedImagePath,
  isWebpMagicBytes,
} from "./image-pipeline";

describe("image-pipeline helpers", () => {
  it("scales landscape, portrait, and smaller images proportionally", () => {
    expect(computeTargetDimensions(1600, 1200, 400)).toEqual({
      width: 400,
      height: 300,
    });
    expect(computeTargetDimensions(800, 1600, 400)).toEqual({
      width: 200,
      height: 400,
    });
    expect(computeTargetDimensions(300, 200, 400)).toEqual({
      width: 300,
      height: 200,
    });
    expect(() => computeTargetDimensions(0, 100)).toThrow(RangeError);
  });

  it("validates RIFF WEBP magic bytes and chunk header strictly", () => {
    const webpHeader = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, // RIFF
      0x12, 0x34, 0x56, 0x78, // file size
      0x57, 0x45, 0x42, 0x50, // WEBP
      0x56, 0x50, 0x38, 0x20, // VP8 
    ]);
    const badChunk = new Uint8Array([
      0x52, 0x49, 0x46, 0x46,
      0x12, 0x34, 0x56, 0x78,
      0x57, 0x45, 0x42, 0x50,
      0x4a, 0x55, 0x4e, 0x4b, // JUNK
    ]);
    const pngHeader = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x00, 0x00, 0x00, 0x00,
    ]);
    expect(isWebpMagicBytes(webpHeader)).toBe(true);
    expect(isWebpMagicBytes(badChunk)).toBe(false);
    expect(isWebpMagicBytes(pngHeader)).toBe(false);
    expect(isWebpMagicBytes(new Uint8Array([0x52, 0x49]))).toBe(false);
  });

  it("accepts only single-depth store-scoped UUID webp paths", () => {
    const storeId = "11111111-1111-4111-8111-111111111111";
    const fileId = "22222222-2222-4222-8222-222222222222";
    expect(isStoreScopedImagePath(`${storeId}/${fileId}.webp`, storeId)).toBe(
      true,
    );
    expect(isStoreScopedImagePath(`${storeId}/abc-123.webp`, storeId)).toBe(
      false,
    );
    expect(isStoreScopedImagePath(`other-store/${fileId}.webp`, storeId)).toBe(
      false,
    );
    expect(isStoreScopedImagePath(`${storeId}/../secret.webp`, storeId)).toBe(
      false,
    );
    expect(isStoreScopedImagePath(`${storeId}/sub/${fileId}.webp`, storeId)).toBe(
      false,
    );
    expect(isStoreScopedImagePath(`${storeId}/${fileId}.png`, storeId)).toBe(
      false,
    );
  });
});

