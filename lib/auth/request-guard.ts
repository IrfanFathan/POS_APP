import { NextResponse } from "next/server";

function validateBrowserOrigin(request: Request): NextResponse | null {
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") {
    return NextResponse.json(
      { error: "Cross-site request blocked.", code: "FORBIDDEN" },
      { status: 403 },
    );
  }

  const origin = request.headers.get("origin");
  const host = request.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost !== host) {
        return NextResponse.json(
          { error: "Invalid request origin.", code: "FORBIDDEN" },
          { status: 403 },
        );
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid request origin.", code: "FORBIDDEN" },
        { status: 403 },
      );
    }
  }

  return null;
}

/**
 * Rejects non-JSON requests and cross-site browser requests on cookie-minting
 * auth endpoints to prevent Login CSRF / CORS-simple form submissions.
 */
export function validateJsonPostOrigin(request: Request): NextResponse | null {
  const contentType = request.headers.get("content-type") ?? "";
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mediaType !== "application/json") {
    return NextResponse.json(
      { error: "Unsupported content type.", code: "UNSUPPORTED_MEDIA_TYPE" },
      { status: 415 },
    );
  }

  return validateBrowserOrigin(request);
}

/**
 * Rejects cross-site browser requests on multipart file-upload endpoints.
 */
export function validateSameOriginRequest(
  request: Request,
): NextResponse | null {
  return validateBrowserOrigin(request);
}

