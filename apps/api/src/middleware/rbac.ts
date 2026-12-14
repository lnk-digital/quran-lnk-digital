import { eq } from "drizzle-orm";
import type { MiddlewareHandler } from "hono";
import { createDb, schema } from "@/db";
import type { UserRole } from "@/lib/jwt";
import type { AppEnv, SupervisorPermissionRecord } from "@/types/app";

export type SupervisorPermissionFlag =
  | "can_manage_payments"
  | "can_manage_students"
  | "can_reset_devices"
  | "can_manage_tickets"
  | "can_manage_content";

const PERMISSION_COLUMN_MAP: Record<
  SupervisorPermissionFlag,
  keyof Omit<SupervisorPermissionRecord, "id" | "supervisorId">
> = {
  can_manage_payments: "canManagePayments",
  can_manage_students: "canManageStudents",
  can_reset_devices: "canResetDevices",
  can_manage_tickets: "canManageTickets",
  can_manage_content: "canManageContent",
};

export interface AccessPolicy {
  /** Roles allowed unconditionally (e.g. ["admin", "teacher"]). */
  roles?: UserRole[];
  /**
   * Granular permissions checked against `supervisor_permissions` when the
   * authenticated user has `role === "supervisor"`.
   */
  supervisorPermissions?: SupervisorPermissionFlag[];
}

/**
 * RBAC middleware supporting `admin`, `teacher`, `student`, and granular
 * `supervisor` permissions checked against `supervisor_permissions`.
 * Must be mounted after `requireAuth`.
 */
export function requireAccess(policy: AccessPolicy): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("authUser");
    if (!user) {
      return c.json(
        { error: "UNAUTHORIZED", message: "Authentication required." },
        401,
      );
    }

    if (policy.roles?.includes(user.role)) {
      await next();
      return;
    }

    if (
      user.role === "supervisor" &&
      policy.supervisorPermissions &&
      policy.supervisorPermissions.length > 0
    ) {
      const db = createDb(c.env.DB);
      const perms = await db.query.supervisorPermissions.findFirst({
        where: eq(schema.supervisorPermissions.supervisorId, user.id),
      });

      if (!perms) {
        return c.json(
          {
            error: "FORBIDDEN",
            message: "Supervisor permissions record not found.",
          },
          403,
        );
      }

      const hasAllPermissions = policy.supervisorPermissions.every((flag) => {
        const key = PERMISSION_COLUMN_MAP[flag];
        return Boolean(perms[key]);
      });

      if (hasAllPermissions) {
        c.set("supervisorPermissions", perms);
        await next();
        return;
      }
    }

    return c.json(
      {
        error: "FORBIDDEN",
        message: "You do not have permission to perform this action.",
      },
      403,
    );
  };
}

/** Restricts access to specific user roles. */
export function requireRole(...roles: UserRole[]): MiddlewareHandler<AppEnv> {
  return requireAccess({ roles });
}

/**
 * Allows `admin` or a `supervisor` holding all specified granular permissions
 * from `supervisor_permissions`.
 */
export function requireSupervisorPermission(
  ...permissions: SupervisorPermissionFlag[]
): MiddlewareHandler<AppEnv> {
  return requireAccess({
    roles: ["admin"],
    supervisorPermissions: permissions,
  });
}
