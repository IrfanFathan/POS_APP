import { NextResponse } from "next/server";

export function mapOrderRpcError(error: {
  code?: string;
  message?: string;
}) {
  if (error.code === "40001") {
    return NextResponse.json(
      {
        error:
          error.message ||
          "Someone changed this order. Reload to see the latest details.",
        code: "ORDER_VERSION_CONFLICT",
      },
      { status: 409 },
    );
  }
  if (error.code === "42501") {
    return NextResponse.json(
      {
        error: error.message || "You do not have permission for this action.",
        code: "FORBIDDEN",
      },
      { status: 403 },
    );
  }
  if (error.code === "22023" || error.code === "23503") {
    return NextResponse.json(
      {
        error: error.message || "Check order details.",
        code: "VALIDATION_ERROR",
      },
      { status: 400 },
    );
  }
  return NextResponse.json(
    {
      error: "Could not update order. Check your internet and try again.",
      code: "SERVER_ERROR",
    },
    { status: 500 },
  );
}

