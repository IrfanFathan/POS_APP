#!/usr/bin/env node
/**
 * Local multi-connection concurrency test for Open Orders:
 *  1) 12 concurrent create_order calls across 3 staff in Store A + 4 concurrent retries sharing one idempotency_key + 4 in Store B
 *  2) 8 parallel complete_open_order calls racing on a single ready order -> exactly 1 sale + 1 bill_no
 * Strictly refuses CI/Vercel or any non-localhost/127.0.0.1 URL.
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
  const parsed = new URL(value);
  if (parsed.hostname !== "127.0.0.1" && parsed.hostname !== "localhost") {
    throw new Error(`REFUSED: ${name} points to '${parsed.hostname}', not localhost/127.0.0.1.`);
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
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || dotenv.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || dotenv.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !anonKey || !serviceKey) {
    throw new Error("Missing Supabase env variables in .env.local.");
  }
  assertLocalUrl("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const suffix = String(Date.now()).slice(-6);
  const createdUserIds = [];
  const createdStoreIds = [];

  async function createAuthUser(label) {
    const email = `ord-conc-${label}-${suffix}@pos.local`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      email_confirm: true,
    });
    if (error || !data?.user) throw error ?? new Error(`Failed creating ${email}`);
    createdUserIds.push(data.user.id);
    return { id: data.user.id, email };
  }

  async function signInByEmail(email) {
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });
    if (linkErr || !linkData?.properties?.hashed_token) {
      throw linkErr ?? new Error(`Failed link for ${email}`);
    }
    const client = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await client.auth.verifyOtp({
      token_hash: linkData.properties.hashed_token,
      type: "magiclink",
    });
    if (error) throw error;
    return client;
  }

  try {
    const [ownerA, mgrA, cashA, ownerB] = await Promise.all([
      createAuthUser("ownerA"),
      createAuthUser("mgrA"),
      createAuthUser("cashA"),
      createAuthUser("ownerB"),
    ]);

    const { data: storeAData, error: storeAErr } = await admin.rpc(
      "admin_create_store_with_owner",
      {
        p_user_id: ownerA.id,
        p_owner_name: "Conc Owner A",
        p_owner_phone: `9811${suffix}`,
        p_pin_hash: fakeScryptHash(),
        p_store_name: `Conc Orders A ${suffix}`,
        p_address: "",
        p_store_phone: "",
      },
    );
    if (storeAErr) throw storeAErr;
    const storeAId = (Array.isArray(storeAData) ? storeAData[0] : storeAData).store_id;
    createdStoreIds.push(storeAId);

    const { error: mgrErr } = await admin.rpc("admin_create_staff_with_pin", {
      p_store_id: storeAId,
      p_user_id: mgrA.id,
      p_name: "Conc Manager A",
      p_phone: `9812${suffix}`,
      p_role: "manager",
      p_pin_hash: fakeScryptHash(),
      p_can_edit_price: true,
      p_can_void: true,
      p_can_discount: true,
      p_can_view_reports: true,
      p_can_create_order: true,
      p_can_mark_ready: true,
      p_can_edit_order_weight: true,
      p_can_cancel_order: true,
    });
    if (mgrErr) throw mgrErr;

    const { error: cashErr } = await admin.rpc("admin_create_staff_with_pin", {
      p_store_id: storeAId,
      p_user_id: cashA.id,
      p_name: "Conc Cashier A",
      p_phone: `9813${suffix}`,
      p_role: "cashier",
      p_pin_hash: fakeScryptHash(),
      p_can_edit_price: false,
      p_can_void: false,
      p_can_discount: false,
      p_can_view_reports: false,
      p_can_create_order: true,
      p_can_mark_ready: false,
      p_can_edit_order_weight: true,
      p_can_cancel_order: false,
    });
    if (cashErr) throw cashErr;

    const { data: storeBData, error: storeBErr } = await admin.rpc(
      "admin_create_store_with_owner",
      {
        p_user_id: ownerB.id,
        p_owner_name: "Conc Owner B",
        p_owner_phone: `9814${suffix}`,
        p_pin_hash: fakeScryptHash(),
        p_store_name: `Conc Orders B ${suffix}`,
        p_address: "",
        p_store_phone: "",
      },
    );
    if (storeBErr) throw storeBErr;
    const storeBId = (Array.isArray(storeBData) ? storeBData[0] : storeBData).store_id;
    createdStoreIds.push(storeBId);

    const [{ data: catA }, { data: catB }] = await Promise.all([
      admin.from("categories").insert({ store_id: storeAId, name: "Chicken", sort_order: 1 }).select("id").single(),
      admin.from("categories").insert({ store_id: storeBId, name: "Chicken", sort_order: 1 }).select("id").single(),
    ]);

    const [{ data: prodA }, { data: prodB }] = await Promise.all([
      admin.from("products").insert({ store_id: storeAId, category_id: catA.id, name: "Broiler", unit: "kg", price_paise: 22000, is_active: true }).select("id").single(),
      admin.from("products").insert({ store_id: storeBId, category_id: catB.id, name: "Broiler", unit: "kg", price_paise: 22000, is_active: true }).select("id").single(),
    ]);

    const [ownerClientA, mgrClientA, cashClientA, storeBClient] = await Promise.all([
      signInByEmail(ownerA.email),
      signInByEmail(mgrA.email),
      signInByEmail(cashA.email),
      signInByEmail(ownerB.email),
    ]);
    const storeAClients = [ownerClientA, mgrClientA, cashClientA];

    // 1. Burst 20 concurrent create_order calls
    const sharedIdemKey = crypto.randomUUID();
    const tasks = [];
    for (let i = 0; i < 12; i++) {
      const c = storeAClients[i % storeAClients.length];
      tasks.push(
        c
          .rpc("create_order", {
            p_customer_id: null,
            p_notes: `Burst ${i}`,
            p_discount_paise: 0,
            p_items: [{ product_id: prodA.id, quantity: 1000 }],
            p_idempotency_key: crypto.randomUUID(),
          })
          .then((res) => ({ kind: "A-unique", res })),
      );
    }
    for (let i = 0; i < 4; i++) {
      tasks.push(
        ownerClientA
          .rpc("create_order", {
            p_customer_id: null,
            p_notes: "Idem retry",
            p_discount_paise: 0,
            p_items: [{ product_id: prodA.id, quantity: 1000 }],
            p_idempotency_key: sharedIdemKey,
          })
          .then((res) => ({ kind: "A-idem", res })),
      );
    }
    for (let i = 0; i < 4; i++) {
      tasks.push(
        storeBClient
          .rpc("create_order", {
            p_customer_id: null,
            p_notes: `B-${i}`,
            p_discount_paise: 0,
            p_items: [{ product_id: prodB.id, quantity: 1000 }],
            p_idempotency_key: crypto.randomUUID(),
          })
          .then((res) => ({ kind: "B-unique", res })),
      );
    }

    const results = await Promise.all(tasks);
    const tokensA = [];
    const tokensB = [];
    const createdOrderIdsA = [];
    const idemOrderIds = new Set();

    for (const item of results) {
      if (item.res.error) {
        throw new Error(`${item.kind} RPC error: ${item.res.error.code} ${item.res.error.message}`);
      }
      const row = Array.isArray(item.res.data) ? item.res.data[0] : item.res.data;
      if (item.kind === "A-unique") {
        tokensA.push(row.token_no);
        createdOrderIdsA.push(row.order_id);
      } else if (item.kind === "A-idem") {
        idemOrderIds.add(row.order_id);
        tokensA.push(row.token_no);
        createdOrderIdsA.push(row.order_id);
      } else {
        tokensB.push(row.token_no);
      }
    }

    if (idemOrderIds.size !== 1) {
      throw new Error(`Expected 1 idempotent order_id, got ${idemOrderIds.size}`);
    }
    const uniqueTokensA = [...new Set(tokensA)].sort((a, b) => a - b);
    if (uniqueTokensA.length !== 13 || uniqueTokensA[0] !== 1 || uniqueTokensA[12] !== 13) {
      throw new Error(`Expected Store A tokens 1..13, got ${uniqueTokensA.join(",")}`);
    }

    const uniqueTokensB = [...new Set(tokensB)].sort((a, b) => a - b);
    if (uniqueTokensB.join(",") !== "1,2,3,4") {
      throw new Error(`Expected Store B tokens 1,2,3,4, got ${uniqueTokensB.join(",")}`);
    }

    // 2. Race 8 parallel complete_open_order calls on one ready order
    const raceOrderId = createdOrderIdsA[0];
    const { error: prepErr } = await ownerClientA.rpc("transition_order_status", {
      p_order_id: raceOrderId,
      p_expected_version: 1,
      p_to_status: "ready",
    });
    if (prepErr) throw prepErr;

    const completeResults = await Promise.all(
      Array.from({ length: 8 }, () =>
        ownerClientA.rpc("complete_open_order", {
          p_order_id: raceOrderId,
          p_expected_version: 2,
          p_customer_id: null,
          p_payment_mode: "cash",
          p_discount_paise: 0,
          p_paid_paise: 0,
          p_complete_request_id: crypto.randomUUID(),
        }),
      ),
    );

    const successes = completeResults.filter((r) => !r.error);
    const conflicts = completeResults.filter((r) => r.error?.code === "40001");
    if (successes.length !== 1 || conflicts.length !== 7) {
      throw new Error(
        `Expected 1 completion + 7 conflicts (40001), got ${successes.length} successes and ${conflicts.length} conflicts`,
      );
    }

    const completedRow = Array.isArray(successes[0].data)
      ? successes[0].data[0]
      : successes[0].data;
    const { data: matchingSales } = await admin
      .from("sales")
      .select("id, bill_no")
      .eq("store_id", storeAId)
      .eq("order_id", raceOrderId);

    if (!matchingSales || matchingSales.length !== 1 || matchingSales[0].bill_no !== completedRow.bill_no) {
      throw new Error("Expected exactly 1 sales row linked to raced order");
    }

    console.log(
      `PASS: 20 concurrent create_order calls + 8-way complete_open_order race verified (Store A tokens 1..13, Store B tokens 1..4, 1 sale B-${String(completedRow.bill_no).padStart(6, "0")}).`,
    );
  } finally {
    // Leave local DB clean if no sales exist, or delete Store B & non-sale Store A rows;
    // since sales are append-only by design, delete auth users only if no sales or reset if desired.
    for (const uid of createdUserIds) {
      await admin.auth.admin.deleteUser(uid).catch(() => {});
    }
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});
