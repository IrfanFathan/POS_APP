#!/usr/bin/env node
/**
 * Local multi-connection concurrency test for F-02 sequential bill numbers.
 *
 * Fires 20 parallel authenticated PostgREST/Postgres connections against local Supabase:
 *  1) 3 staff in Store A (owner, manager, cashier) creating 12 unique sales concurrently.
 *  2) 4 simultaneous retries sharing one idempotency_key in Store A.
 *  3) 1 owner in Store B creating 4 concurrent sales at the same instant.
 *
 * Verifies per-store uniqueness, gaplessness, ordering, idempotency, and zero deadlocks.
 * Strictly refuses to run in CI/Vercel or against any non-localhost/127.0.0.1 URL.
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";

function loadDotEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) {
    throw new Error(".env.local is missing; aborting concurrency test.");
  }
  const env = {};
  for (const rawLine of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    env[key] = val;
  }
  return env;
}

function assertLocalUrl(name, value) {
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error(`REFUSED: ${name} is not a valid URL.`);
  }
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error(
      `REFUSED: ${name} points to '${parsed.hostname}', not localhost/127.0.0.1.`,
    );
  }
}

function fakeScryptHash() {
  const salt = crypto.randomBytes(16).toString("hex");
  const dk = crypto.scryptSync("2468", salt, 32).toString("hex");
  return `v1:${salt}:${dk}`;
}

async function main() {
  if (process.env.CI || process.env.VERCEL) {
    throw new Error("REFUSED: concurrency test cannot run in CI or VERCEL.");
  }

  const dotenv = loadDotEnvLocal();
  const supabaseUrl =
    process.env.NEXT_PUBLIC_SUPABASE_URL || dotenv.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey =
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    dotenv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || dotenv.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error("Missing Supabase env variables in .env.local.");
  }
  assertLocalUrl("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load Store A (Malabar Poultry), 3 staff user_ids (owner/manager/cashier), and active product
  const { data: storeA, error: storeAErr } = await admin
    .from("stores")
    .select("id")
    .eq("name", "Malabar Poultry")
    .single();
  if (storeAErr || !storeA) {
    throw new Error(`Missing Malabar Poultry store: ${storeAErr?.message}`);
  }

  const { data: staffRowsA, error: staffErrA } = await admin
    .from("staff")
    .select("user_id, role")
    .eq("store_id", storeA.id)
    .eq("is_active", true)
    .in("role", ["owner", "manager", "cashier"]);
  if (staffErrA || !staffRowsA?.length) {
    throw new Error(`Missing staff in Store A: ${staffErrA?.message}`);
  }

  const { data: prodA } = await admin
    .from("products")
    .select("id")
    .eq("store_id", storeA.id)
    .eq("is_active", true)
    .limit(1)
    .single();
  if (!prodA) throw new Error("No active product in Store A");

  // Create Store B owner auth user + store atomically for parallel cross-store testing
  const uniqueSuffix = String(Date.now()).slice(-6);
  const phoneB = `9988${uniqueSuffix}`;
  const emailB = `concurrency-${uniqueSuffix}@pos.local`;
  const { data: userBResp, error: userBErr } = await admin.auth.admin.createUser({
    email: emailB,
    email_confirm: true,
  });
  if (userBErr || !userBResp?.user) {
    throw new Error(`Failed creating Auth user B: ${userBErr?.message}`);
  }

  let storeBId = null;
  let allStoreABills = [];
  let retryBillNos = new Set();
  let storeARetryRows = [];
  let storeAClients = [];
  let storeBBills = [];

  try {
    const { data: signupData, error: signupErr } = await admin.rpc(
      "admin_create_store_with_owner",
      {
        p_user_id: userBResp.user.id,
        p_owner_name: "Concurrency Owner B",
        p_owner_phone: phoneB,
        p_pin_hash: fakeScryptHash(),
        p_store_name: `Concurrency Store ${uniqueSuffix}`,
        p_address: "",
        p_store_phone: "",
      },
    );
    if (signupErr) {
      throw new Error(`Failed creating Store B: ${signupErr.message}`);
    }
    const signupRow = Array.isArray(signupData) ? signupData[0] : signupData;
    storeBId = signupRow.store_id;

    const { data: catB, error: catBErr } = await admin
      .from("categories")
      .insert({ store_id: storeBId, name: "Concurrency Cat", sort_order: 1 })
      .select("id")
      .single();
    if (catBErr) throw catBErr;

    const { data: prodB, error: prodBErr } = await admin
      .from("products")
      .insert({
        store_id: storeBId,
        category_id: catB.id,
        name: "Concurrency Broiler",
        unit: "kg",
        price_paise: 24000,
        is_active: true,
      })
      .select("id")
      .single();
    if (!prodB || prodBErr) throw prodBErr;

    // Helper: sign an isolated Supabase client into a staff account via admin magiclink OTP
    async function signInByUserId(userId) {
      const { data: userResp, error: userErr } = await admin.auth.admin.getUserById(userId);
      const email = userResp?.user?.email;
      if (userErr || !email) {
        throw new Error(`Missing email for user ${userId}: ${userErr?.message}`);
      }
      const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });
      const tokenHash = linkData?.properties?.hashed_token;
      if (linkErr || !tokenHash) {
        throw new Error(`Failed magiclink for ${email}: ${linkErr?.message}`);
      }
      const client = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: otpErr } = await client.auth.verifyOtp({
        token_hash: tokenHash,
        type: "magiclink",
      });
      if (otpErr) {
        throw new Error(`OTP verify failed for ${email}: ${otpErr.message}`);
      }
      return client;
    }

    storeAClients = await Promise.all(
      staffRowsA.map((s) => signInByUserId(s.user_id)),
    );
    const storeBClient = await signInByUserId(userBResp.user.id);

    // Baseline max bill_no for Store A before burst
    const { data: maxRowA, error: maxErrA } = await admin
      .from("sales")
      .select("bill_no")
      .eq("store_id", storeA.id)
      .order("bill_no", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (maxErrA) throw maxErrA;
    const startBillA = maxRowA?.bill_no ?? 0;

    // Fire 20 concurrent RPC calls simultaneously:
    // - 12 unique sales across 3 staff roles in Store A
    // - 4 concurrent retries sharing ONE idempotency key in Store A
    // - 4 sales in Store B simultaneously
    const sharedIdemKey = crypto.randomUUID();
    const tasks = [];

    for (let i = 0; i < 12; i++) {
      const client = storeAClients[i % storeAClients.length];
      tasks.push(
        client
          .rpc("create_sale", {
            p_customer_id: null,
            p_payment_mode: "cash",
            p_discount_paise: 0,
            p_paid_paise: 0,
            p_items: [{ product_id: prodA.id, quantity: 500 + i * 10, options: {} }],
            p_idempotency_key: crypto.randomUUID(),
          })
          .then((res) => ({ kind: "storeA-unique", res })),
      );
    }

    for (let i = 0; i < 4; i++) {
      const client = storeAClients[i % storeAClients.length];
      tasks.push(
        client
          .rpc("create_sale", {
            p_customer_id: null,
            p_payment_mode: "upi",
            p_discount_paise: 0,
            p_paid_paise: 0,
            p_items: [{ product_id: prodA.id, quantity: 1000, options: {} }],
            p_idempotency_key: sharedIdemKey,
          })
          .then((res) => ({ kind: "storeA-retry", res })),
      );
    }

    for (let i = 0; i < 4; i++) {
      tasks.push(
        storeBClient
          .rpc("create_sale", {
            p_customer_id: null,
            p_payment_mode: "cash",
            p_discount_paise: 0,
            p_paid_paise: 0,
            p_items: [{ product_id: prodB.id, quantity: 1000, options: {} }],
            p_idempotency_key: crypto.randomUUID(),
          })
          .then((res) => ({ kind: "storeB-unique", res })),
      );
    }

    const results = await Promise.all(tasks);
    const errors = results
      .filter((r) => r.res.error)
      .map((r) => ({ kind: r.kind, error: r.res.error }));
    if (errors.length > 0) {
      throw new Error(`Concurrency RPC errors: ${JSON.stringify(errors)}`);
    }

    const rowsOf = (kind) =>
      results
        .filter((r) => r.kind === kind)
        .map((r) => (Array.isArray(r.res.data) ? r.res.data[0] : r.res.data));

    const storeAUniqueRows = rowsOf("storeA-unique");
    storeARetryRows = rowsOf("storeA-retry");
    const storeBRows = rowsOf("storeB-unique");

    // 1) All 4 simultaneous duplicate retries must return same sale_id and bill_no
    const retrySaleIds = new Set(storeARetryRows.map((r) => r.sale_id));
    retryBillNos = new Set(storeARetryRows.map((r) => r.bill_no));
    if (retrySaleIds.size !== 1 || retryBillNos.size !== 1) {
      throw new Error(
        `Concurrent idempotency mismatch: saleIds=${[...retrySaleIds]} billNos=${[...retryBillNos]}`,
      );
    }

    // 2) Store A assigned 13 contiguous gapless bill numbers (12 unique + 1 retried)
    allStoreABills = [
      ...storeAUniqueRows.map((r) => r.bill_no),
      [...retryBillNos][0],
    ].sort((a, b) => a - b);

    if (new Set(allStoreABills).size !== 13) {
      throw new Error(`Duplicate Store A bill_no: ${allStoreABills}`);
    }
    for (let i = 0; i < allStoreABills.length; i++) {
      if (allStoreABills[i] !== startBillA + i + 1) {
        throw new Error(
          `Store A sequence gap/order mismatch at index ${i}: expected ${startBillA + i + 1}, got ${allStoreABills[i]}`,
        );
      }
    }

    // 3) Store B assigned 1..4 independently in parallel with Store A
    storeBBills = storeBRows.map((r) => r.bill_no).sort((a, b) => a - b);
    for (let i = 0; i < storeBBills.length; i++) {
      if (storeBBills[i] !== i + 1) {
        throw new Error(
          `Store B sequence mismatch: expected [1,2,3,4], got ${storeBBills}`,
        );
      }
    }

    // 4) Chronological ordering check: within a store, historical sales are ordered chronologically
    // and concurrent transactions started within the same sub-second burst may commit within a few ms of each other.
    const { data: verifyRowsA } = await admin
      .from("sales")
      .select("bill_no, created_at")
      .eq("store_id", storeA.id)
      .order("bill_no", { ascending: true });
    for (let i = 1; i < (verifyRowsA?.length ?? 0); i++) {
      const prev = new Date(verifyRowsA[i - 1].created_at).getTime();
      const curr = new Date(verifyRowsA[i].created_at).getTime();
      if (curr + 500 < prev) {
        throw new Error(
          `Created-at out of order vs bill_no in Store A (>500ms inversion): ${JSON.stringify([verifyRowsA[i - 1], verifyRowsA[i]])}`,
        );
      }
    }
  } finally {
    // Best-effort cleanup of ephemeral Store B products/categories/user (sales remain append-only on stores with sales)
    if (storeBId) {
      await admin.from("products").delete().eq("store_id", storeBId);
      await admin.from("categories").delete().eq("store_id", storeBId);
    }
    await admin.auth.admin.updateUserById(userBResp.user.id, {
      ban_duration: "876000h",
    }).catch(() => {});
  }

  console.log(
    JSON.stringify(
      {
        status: "PASS",
        deadlocks: 0,
        storeAConnections: storeAClients.length,
        storeABillsRange: `${allStoreABills[0]}..${allStoreABills[allStoreABills.length - 1]}`,
        storeACount: allStoreABills.length,
        sharedRetryCount: storeARetryRows.length,
        sharedRetryBillNo: [...retryBillNos][0],
        storeBBills,
      },
      null,
      2,
    ),
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
