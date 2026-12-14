import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireSupervisorPermission } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.use("*", requireAuth);

/**
 * Unbinds a user's locked device_id ("فك ارتباط الجهاز").
 * Accessible to Admin or a Supervisor with `can_reset_devices`.
 */
adminRoutes.post(
  "/users/:id/reset-device",
  requireSupervisorPermission("can_reset_devices"),
  async (c) => {
    const targetUserId = c.req.param("id");
    const actor = c.get("authUser");
    const db = createDb(c.env.DB);

    const targetUser = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
      columns: { id: true, deviceId: true },
    });

    if (!targetUser) {
      return c.json(
        { error: "NOT_FOUND", message: "User not found." },
        404,
      );
    }

    await db.batch([
      db
        .update(schema.users)
        .set({ deviceId: null })
        .where(eq(schema.users.id, targetUserId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "reset_device",
        detailsJson: {
          targetUserId,
          previousDeviceId: targetUser.deviceId,
        },
      }),
    ]);

    return c.json({
      ok: true,
      message: "Device unbound successfully.",
      user_id: targetUserId,
    });
  },
);
