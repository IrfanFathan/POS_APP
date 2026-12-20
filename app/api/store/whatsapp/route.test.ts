import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH } from "./route";

const mockGetActiveStaffContext = vi.fn();
const mockCreateServerSupabaseClient = vi.fn();

vi.mock("@/lib/auth/session", () => ({
  getActiveStaffContext: () => mockGetActiveStaffContext(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createServerSupabaseClient: () => mockCreateServerSupabaseClient(),
}));

function makeReq(body: unknown) {
  return new Request("http://localhost:3000/api/store/whatsapp", {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      host: "localhost:3000",
    },
    body: JSON.stringify(body),
  });
}

describe("PATCH /api/store/whatsapp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-owner",
      storeId: "store-1",
      role: "owner",
    });
  });

  it("blocks non-owners with 403", async () => {
    mockGetActiveStaffContext.mockResolvedValue({
      id: "staff-mgr",
      storeId: "store-1",
      role: "manager",
    });

    const res = await PATCH(
      makeReq({
        billFooter: "Thanks",
        whatsappTemplate: "Hi",
        whatsappReminderTemplate: "Due",
        whatsappAskBeforeSend: true,
      }),
    );
    expect(res.status).toBe(403);
  });

  it("updates WhatsApp & bill settings for owner", async () => {
    mockCreateServerSupabaseClient.mockResolvedValue({
      from: () => ({
        update: () => ({
          eq: () => ({
            select: () => ({
              single: async () => ({
                data: {
                  bill_footer: "Visit again!",
                  whatsapp_template: "Hi {customer}",
                  whatsapp_reminder_template: "Due {due}",
                  whatsapp_ask_before_send: false,
                },
                error: null,
              }),
            }),
          }),
        }),
      }),
    });

    const res = await PATCH(
      makeReq({
        billFooter: "Visit again!",
        whatsappTemplate: "Hi {customer}",
        whatsappReminderTemplate: "Due {due}",
        whatsappAskBeforeSend: false,
      }),
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      settings: { billFooter: string; whatsappAskBeforeSend: boolean };
    };
    expect(json.settings.billFooter).toBe("Visit again!");
    expect(json.settings.whatsappAskBeforeSend).toBe(false);
  });
});

