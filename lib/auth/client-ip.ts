import net from "node:net";

function extractValidIp(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return net.isIP(trimmed) !== 0 ? trimmed : null;
}

/**
 * Extracts a validated client IP from proxy-controlled headers.
 * Prefers platform-overwritten single-IP headers before the rightmost
 * x-forwarded-for hop appended by the edge proxy. Returns null when unavailable
 * so unproxied callers do not share a global lockout bucket.
 */
export function getClientIp(request: Request): string | null {
  const vercelIp = extractValidIp(
    request.headers.get("x-vercel-forwarded-for")?.split(",").pop(),
  );
  if (vercelIp) return vercelIp;

  const cfIp = extractValidIp(request.headers.get("cf-connecting-ip"));
  if (cfIp) return cfIp;

  const realIp = extractValidIp(request.headers.get("x-real-ip"));
  if (realIp) return realIp;

  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const parts = forwarded.split(",");
    const rightmost = extractValidIp(parts[parts.length - 1]);
    if (rightmost) return rightmost;
  }

  return null;
}
