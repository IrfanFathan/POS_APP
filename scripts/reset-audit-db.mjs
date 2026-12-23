import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { createClient } from "@supabase/supabase-js";

const scryptAsync = promisify(crypto.scrypt);
const ROOT = process.cwd();
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost"]);
const SEED_STORE_ID = "11111111-1111-4111-8111-111111111111";

const SAMPLE_PRODUCT_IMAGES = [
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd1", file: "design/images/product_1.png" },
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd2", file: "design/images/product_2.png" },
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd3", file: "design/images/product_3.png" },
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd4", file: "design/images/product_4.png" },
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd5", file: "design/images/product_5.png" },
  { id: "dddddddd-dddd-4ddd-8ddd-ddddddddddd7", file: "design/images/product_6.png" },
];

function loadEnvLocal() {
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local is missing. Refusing to reset database.");
  }
  const parsed = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    parsed[key] = val;
  }
  return { ...parsed, ...process.env };
}

function assertLocalUrl(label, rawUrl) {
  let host = "";
  try {
    host = new URL(rawUrl).hostname.toLowerCase();
  } catch {
    throw new Error(`Invalid URL for ${label}. Refusing to proceed.`);
  }
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `REFUSED: ${label} resolves to "${host}". db:reset-audit only permits 127.0.0.1 or localhost.`,
    );
  }
}

function parseLocalTestAccounts() {
  const accountsPath = path.join(ROOT, "docs/local-test-accounts.local.md");
  if (!fs.existsSync(accountsPath)) {
    throw new Error(
      "Missing gitignored docs/local-test-accounts.local.md with local test PINs.",
    );
  }
  const entries = [];
  for (const line of fs.readFileSync(accountsPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/\|\s*(Owner|Manager|Cashier)\s*\|\s*[^|]+\|\s*`?(\d{10,15})`?\s*\|\s*`?(\d{4})`?\s*\|/i);
    if (m) {
      entries.push({ role: m[1].toLowerCase(), phone: m[2], pin: m[3] });
    }
  }
  if (entries.length < 3) {
    throw new Error("Could not find Owner, Manager, and Cashier phone+PIN rows in docs/local-test-accounts.local.md.");
  }
  return entries;
}

async function hashLocalPin(pin, pepper) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = await scryptAsync(`${pin}:${pepper}`, salt, 64);
  return `scrypt:${salt}:${Buffer.from(derived).toString("hex")}`;
}

function runPsqlFileOrSql({ sqlFile, sqlText }) {
  const args = [
    "exec",
    "-i",
    "supabase_db_POS_APP",
    "psql",
    "-U",
    "postgres",
    "-d",
    "postgres",
    "-v",
    "ON_ERROR_STOP=1",
  ];
  const input = sqlFile ? fs.readFileSync(sqlFile, "utf8") : sqlText;
  execFileSync("docker", args, { input, stdio: ["pipe", "inherit", "inherit"] });
}

async function convertPngToSmallWebp() {
  const { chromium } = await import("playwright");
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
  });
  try {
    const page = await browser.newPage();
    const results = new Map();
    for (const item of SAMPLE_PRODUCT_IMAGES) {
      const abs = path.join(ROOT, item.file);
      if (!fs.existsSync(abs)) continue;
      const b64 = fs.readFileSync(abs).toString("base64");
      const dataUrl = `data:image/png;base64,${b64}`;
      const webpB64 = await page.evaluate(async (src) => {
        const img = new Image();
        img.src = src;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
        const maxSide = 400;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const webpUrl = canvas.toDataURL("image/webp", 0.8);
        return webpUrl.split(",")[1];
      }, dataUrl);
      results.set(item.id, Buffer.from(webpB64, "base64"));
    }
    return results;
  } finally {
    await browser.close();
  }
}

async function main() {
  if (process.env.CI || process.env.VERCEL) {
    throw new Error("REFUSED: db:reset-audit cannot run in CI or Vercel environments.");
  }

  const env = loadEnvLocal();
  const supabaseUrl = env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;
  const pepper = env.PIN_PEPPER;

  if (!supabaseUrl) throw new Error("NEXT_PUBLIC_SUPABASE_URL is missing in .env.local.");
  assertLocalUrl("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
  if (env.SUPABASE_DB_URL) assertLocalUrl("SUPABASE_DB_URL", env.SUPABASE_DB_URL);
  if (env.DATABASE_URL) assertLocalUrl("DATABASE_URL", env.DATABASE_URL);
  if (!serviceKey || !pepper) {
    throw new Error("SUPABASE_SERVICE_ROLE_KEY and PIN_PEPPER must be set in .env.local.");
  }

  const accounts = parseLocalTestAccounts();

  console.log("1/5 Running local `supabase db reset --local` (migrations + seed.sql)...");
  const reset = spawnSync("npx", ["supabase", "db", "reset", "--local"], {
    cwd: ROOT,
    stdio: "inherit",
  });
  if (reset.status !== 0) {
    throw new Error(`supabase db reset failed with code ${reset.status}`);
  }

  console.log("2/5 Normalizing nullable GoTrue token columns on local auth.users...");
  runPsqlFileOrSql({
    sqlText: `
      UPDATE auth.users
         SET confirmation_token = COALESCE(confirmation_token, ''),
             recovery_token = COALESCE(recovery_token, ''),
             email_change_token_new = COALESCE(email_change_token_new, ''),
             email_change = COALESCE(email_change, ''),
             phone_change = COALESCE(phone_change, ''),
             phone_change_token = COALESCE(phone_change_token, ''),
             email_change_token_current = COALESCE(email_change_token_current, ''),
             reauthentication_token = COALESCE(reauthentication_token, '');
    `,
  });

  console.log("3/5 Upserting local test staff PINs via admin_upsert_staff_pin...");
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  for (const acc of accounts) {
    const { data: staffRow, error: staffErr } = await admin
      .from("staff")
      .select("id")
      .eq("phone", acc.phone)
      .maybeSingle();
    if (staffErr || !staffRow?.id) {
      throw new Error(`Could not find seeded staff for phone ending in ${acc.phone.slice(-4)}.`);
    }
    const pinHash = await hashLocalPin(acc.pin, pepper);
    const { error: pinErr } = await admin.rpc("admin_upsert_staff_pin", {
      p_staff_id: staffRow.id,
      p_pin_hash: pinHash,
    });
    if (pinErr) {
      throw new Error(`Failed setting PIN for ${acc.role}: ${pinErr.message}`);
    }
  }

  console.log("4/5 Applying synthetic audit dataset (supabase/audit-data.sql)...");
  runPsqlFileOrSql({ sqlFile: path.join(ROOT, "supabase/audit-data.sql") });

  if (!process.argv.includes("--no-images")) {
    console.log("5/5 Uploading compressed WebP product photos from design/images/...");
    try {
      const webpMap = await convertPngToSmallWebp();
      for (const [productId, buf] of webpMap.entries()) {
        const objectPath = `${SEED_STORE_ID}/${crypto.randomUUID()}.webp`;
        const { error: upErr } = await admin.storage
          .from("product-images")
          .upload(objectPath, buf, { contentType: "image/webp", upsert: false });
        if (upErr) throw upErr;
        const { error: updErr } = await admin
          .from("products")
          .update({ image_path: objectPath })
          .eq("store_id", SEED_STORE_ID)
          .eq("id", productId);
        if (updErr) throw updErr;
      }
      console.log(`Uploaded ${webpMap.size} WebP photos (product 6 kept photo-less).`);
    } catch (err) {
      console.warn("Warning: Could not upload sample WebP images:", err.message);
    }
  }

  console.log("Local audit database reset complete.");
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
