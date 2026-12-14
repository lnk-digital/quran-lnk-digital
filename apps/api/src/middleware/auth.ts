import { eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { createDb, schema } from "@/db";
import { verifyAuthToken } from "@/lib/jwt";
import type { AppEnv } from "@/types/app";

function extractBearerToken(authHeader: string | undefined): string | null {
  if (!authHeader) return null;
  const [scheme, token] = authHeader.split(" ");
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) {
    return null;
  }
  return token.trim() || null;
}

function extractDeviceIdHeader(headers: {
  (name: string): string | undefined;
}): string | null {
  const raw =
    headers("x-device-id") ?? headers("device_id") ?? headers("device-id");
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Verifies the Bearer JWT, loads the user from D1, checks account status,
 * and enforces the Single-Device Lock for students by comparing the incoming
 * `device_id` header against the student's registered `device_id` in D1.
 */
export const requireAuth: MiddlewareHandler<AppEnv> = async (c, next) => {
  const token = extractBearerToken(c.req.header("Authorization"));
  if (!token) {
    return c.json(
      { error: "UNAUTHORIZED", message: "Missing or invalid Authorization header." },
      401,
    );
  }

  const payload = await verifyAuthToken(token, c.env.JWT_SECRET);
  if (!payload) {
    return c.json(
      { error: "UNAUTHORIZED", message: "Invalid or expired token." },
      401,
    );
  }

  const db = createDb(c.env.DB);
  const user = await db.query.users.findFirst({
    where: eq(schema.users.id, payload.sub),
    columns: {
      id: true,
      name: true,
      email: true,
      phone: true,
      whatsapp: true,
      role: true,
      gender: true,
      ageGroup: true,
      status: true,
      deviceId: true,
    },
  });

  if (!user) {
    return c.json(
      { error: "UNAUTHORIZED", message: "User account not found." },
      401,
    );
  }

  if (user.status !== "active") {
    return c.json(
      {
        error: "ACCOUNT_INACTIVE",
        message:
          user.status === "pending"
            ? "Account is pending approval."
            : "Account is suspended.",
      },
      403,
    );
  }

  if (user.role === "student") {
    const incomingDeviceId = extractDeviceIdHeader((name) =>
      c.req.header(name),
    );
    if (!user.deviceId || !incomingDeviceId || incomingDeviceId !== user.deviceId) {
      return c.json(
        {
          error: "DEVICE_LOCK_MISMATCH",
          message:
            "Device verification failed. This account is locked to another device or has been reset.",
        },
        403,
      );
    }
  }

  c.set("authUser", user);
  await next();
};
