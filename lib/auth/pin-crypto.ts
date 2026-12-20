import crypto from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";

if (typeof window !== "undefined") {
  throw new Error("lib/auth/pin-crypto is server-only.");
}

const scryptAsync = promisify(crypto.scrypt);

const pepperSchema = z
  .string({ error: "PIN_PEPPER is required." })
  .trim()
  .min(16, "PIN_PEPPER must be at least 16 characters.");

const SCRYPT_KEY_LEN = 64;

function getPinPepper(): string {
  const parsed = pepperSchema.safeParse(process.env.PIN_PEPPER);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => i.message).join(" ");
    throw new Error(`Invalid PIN_PEPPER configuration: ${details}`);
  }
  return parsed.data;
}

export async function hashPin(pin: string): Promise<string> {
  const pepper = getPinPepper();
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = (await scryptAsync(
    `${pin}:${pepper}`,
    salt,
    SCRYPT_KEY_LEN,
  )) as Buffer;

  return `scrypt:${salt}:${derived.toString("hex")}`;
}

export async function verifyPin(
  pin: string,
  storedHash: string,
): Promise<boolean> {
  const parts = storedHash.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }

  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) {
    return false;
  }

  const expectedBuf = Buffer.from(expectedHex, "hex");
  if (expectedBuf.length !== SCRYPT_KEY_LEN) {
    return false;
  }

  const pepper = getPinPepper();
  const derived = (await scryptAsync(
    `${pin}:${pepper}`,
    salt,
    SCRYPT_KEY_LEN,
  )) as Buffer;

  if (derived.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(derived, expectedBuf);
}

