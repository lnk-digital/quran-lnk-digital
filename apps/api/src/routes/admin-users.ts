import { and, desc, eq, inArray, like, or } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { platformConfig } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { hashPassword } from "@/lib/password";
import { requireRole, requireSupervisorPermission } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

const userRoleSchema = z.enum(["student", "teacher", "supervisor", "admin"]);
const userStatusSchema = z.enum(["pending", "active", "suspended"]);
const genderSchema = z.enum(["male", "female"]);
const ageGroupSchema = z.enum(["adult", "child"]);

const updateUserProfileSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    whatsapp: z.string().trim().min(6).max(30).optional().nullable(),
    gender: genderSchema.optional(),
    age_group: ageGroupSchema.optional(),
    status: userStatusSchema.optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

const updateEnrollmentStatusSchema = z.object({
  status: z.enum(["active", "cancelled"]),
  end_date: z.string().datetime().optional().nullable(),
});

const teacherStatusUpdateSchema = z.object({
  status: z.enum(["active", "suspended"]),
  reason: z.string().trim().max(500).optional(),
});

const teacherPayoutSchema = z
  .object({
    payout_type: z.enum([
      "percentage",
      "fixed_per_student",
      "fixed_per_group",
    ]),
    payout_value: z.number().min(0),
  })
  .refine(
    (val) => val.payout_type !== "percentage" || val.payout_value <= 100,
    {
      message: "Percentage payout_value cannot exceed 100.",
      path: ["payout_value"],
    },
  );

const permissionsInputSchema = z.object({
  can_manage_payments: z.boolean().optional(),
  can_manage_students: z.boolean().optional(),
  can_reset_devices: z.boolean().optional(),
  can_manage_tickets: z.boolean().optional(),
  can_manage_content: z.boolean().optional(),
});

const createSupervisorSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  phone: z.string().trim().min(6).max(30),
  whatsapp: z.string().trim().min(6).max(30).optional().nullable(),
  gender: genderSchema,
  age_group: ageGroupSchema.default("adult"),
  status: userStatusSchema.default("active"),
  permissions: permissionsInputSchema.default({}),
});

const updateSupervisorSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    email: z.string().trim().email().optional(),
    password: z.string().min(8).max(128).optional(),
    phone: z.string().trim().min(6).max(30).optional(),
    whatsapp: z.string().trim().min(6).max(30).optional().nullable(),
    gender: genderSchema.optional(),
    age_group: ageGroupSchema.optional(),
    status: userStatusSchema.optional(),
    permissions: permissionsInputSchema.optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

function formatUser(u: {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string | null;
  role: "student" | "teacher" | "supervisor" | "admin";
  gender: "male" | "female";
  ageGroup: "adult" | "child";
  status: "pending" | "active" | "suspended";
  deviceId: string | null;
  createdAt: string;
}) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    whatsapp: u.whatsapp,
    role: u.role,
    gender: u.gender,
    age_group: u.ageGroup,
    status: u.status,
    has_device_lock: Boolean(u.deviceId),
    created_at: u.createdAt,
  };
}

function formatPermissions(p: {
  canManagePayments: boolean;
  canManageStudents: boolean;
  canResetDevices: boolean;
  canManageTickets: boolean;
  canManageContent: boolean;
}) {
  return {
    can_manage_payments: p.canManagePayments,
    can_manage_students: p.canManageStudents,
    can_reset_devices: p.canResetDevices,
    can_manage_tickets: p.canManageTickets,
    can_manage_content: p.canManageContent,
  };
}

export const adminUsersRoutes = new Hono<AppEnv>();

// ============================================================================
// Users & Students Management
// ============================================================================

adminUsersRoutes.get(
  "/users",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const actor = c.get("authUser");
    const roleParam = c.req.query("role");
    const statusParam = c.req.query("status");
    const search = c.req.query("search")?.trim();
    const page = Math.max(1, Number(c.req.query("page") ?? 1) || 1);
    const rawLimit = Number(
      c.req.query("limit") ?? platformConfig.pagination.defaultPageSize,
    );
    const limit = Math.min(
      platformConfig.pagination.maxPageSize,
      Math.max(1, rawLimit || platformConfig.pagination.defaultPageSize),
    );
    const offset = (page - 1) * limit;

    const conditions = [];

    if (actor.role === "supervisor") {
      conditions.push(eq(schema.users.role, "student"));
    } else if (roleParam) {
      const parsedRole = userRoleSchema.safeParse(roleParam);
      if (!parsedRole.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid role filter." },
          400,
        );
      }
      conditions.push(eq(schema.users.role, parsedRole.data));
    }

    if (statusParam) {
      const parsedStatus = userStatusSchema.safeParse(statusParam);
      if (!parsedStatus.success) {
        return c.json(
          { error: "VALIDATION_ERROR", message: "Invalid status filter." },
          400,
        );
      }
      conditions.push(eq(schema.users.status, parsedStatus.data));
    }

    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          like(schema.users.name, pattern),
          like(schema.users.email, pattern),
          like(schema.users.phone, pattern),
        ),
      );
    }

    const db = createDb(c.env.DB);
    const rows = await db.query.users.findMany({
      where: conditions.length > 0 ? and(...conditions) : undefined,
      orderBy: [desc(schema.users.createdAt)],
      limit,
      offset,
    });

    return c.json({
      page,
      limit,
      users: rows.map(formatUser),
    });
  },
);

adminUsersRoutes.get(
  "/users/:id",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const actor = c.get("authUser");
    const targetUserId = c.req.param("id");
    const db = createDb(c.env.DB);

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
    });

    if (!user) {
      return c.json({ error: "NOT_FOUND", message: "User not found." }, 404);
    }

    if (actor.role === "supervisor" && user.role !== "student") {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Supervisors can only manage student accounts.",
        },
        403,
      );
    }

    const [teacherProfile, supervisorPerms, studentEnrollments] =
      await Promise.all([
        user.role === "teacher"
          ? db.query.teacherProfiles.findFirst({
              where: eq(schema.teacherProfiles.userId, user.id),
            })
          : Promise.resolve(null),
        user.role === "supervisor"
          ? db.query.supervisorPermissions.findFirst({
              where: eq(schema.supervisorPermissions.supervisorId, user.id),
            })
          : Promise.resolve(null),
        user.role === "student"
          ? db.query.enrollments.findMany({
              where: eq(schema.enrollments.studentId, user.id),
            })
          : Promise.resolve([]),
      ]);

    return c.json({
      user: formatUser(user),
      ...(teacherProfile
        ? {
            teacher_profile: {
              id: teacherProfile.id,
              job: teacherProfile.job,
              memorization_details: teacherProfile.memorizationDetails,
              bio: teacherProfile.bio,
              payout_type: teacherProfile.payoutType,
              payout_value: teacherProfile.payoutValue,
            },
          }
        : {}),
      ...(supervisorPerms
        ? { permissions: formatPermissions(supervisorPerms) }
        : {}),
      ...(user.role === "student"
        ? {
            enrollments: studentEnrollments.map((e) => ({
              id: e.id,
              group_id: e.groupId,
              start_date: e.startDate,
              end_date: e.endDate,
              status: e.status,
              progress_percentage: e.progressPercentage,
            })),
          }
        : {}),
    });
  },
);

adminUsersRoutes.patch(
  "/users/:id",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const actor = c.get("authUser");
    const targetUserId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = updateUserProfileSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const existing = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
    });

    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: "User not found." }, 404);
    }

    if (actor.role === "supervisor" && existing.role !== "student") {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Supervisors can only edit student profiles.",
        },
        403,
      );
    }

    const data = parsed.data;
    if (data.email && data.email.toLowerCase() !== existing.email.toLowerCase()) {
      const emailOwner = await db.query.users.findFirst({
        where: eq(schema.users.email, data.email.toLowerCase()),
        columns: { id: true },
      });
      if (emailOwner && emailOwner.id !== targetUserId) {
        return c.json(
          { error: "EMAIL_EXISTS", message: "Email is already in use." },
          409,
        );
      }
    }

    await db.batch([
      db
        .update(schema.users)
        .set({
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.email !== undefined
            ? { email: data.email.toLowerCase() }
            : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.whatsapp !== undefined ? { whatsapp: data.whatsapp } : {}),
          ...(data.gender !== undefined ? { gender: data.gender } : {}),
          ...(data.age_group !== undefined
            ? { ageGroup: data.age_group }
            : {}),
          ...(data.status !== undefined ? { status: data.status } : {}),
        })
        .where(eq(schema.users.id, targetUserId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "update_user_profile",
        detailsJson: {
          targetUserId,
          updatedFields: Object.keys(data),
        },
      }),
    ]);

    const updated = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
    });

    return c.json({
      ok: true,
      user: updated ? formatUser(updated) : null,
    });
  },
);

adminUsersRoutes.get(
  "/users/:id/enrollments",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const targetUserId = c.req.param("id");
    const db = createDb(c.env.DB);

    const user = await db.query.users.findFirst({
      where: eq(schema.users.id, targetUserId),
      columns: { id: true, role: true },
    });
    if (!user) {
      return c.json({ error: "NOT_FOUND", message: "User not found." }, 404);
    }

    const rows = await db
      .select({
        id: schema.enrollments.id,
        studentId: schema.enrollments.studentId,
        groupId: schema.enrollments.groupId,
        groupName: schema.groups.name,
        surah: schema.groups.surah,
        startDate: schema.enrollments.startDate,
        endDate: schema.enrollments.endDate,
        status: schema.enrollments.status,
        progressPercentage: schema.enrollments.progressPercentage,
      })
      .from(schema.enrollments)
      .leftJoin(
        schema.groups,
        eq(schema.enrollments.groupId, schema.groups.id),
      )
      .where(eq(schema.enrollments.studentId, targetUserId));

    return c.json({
      enrollments: rows.map((r) => ({
        id: r.id,
        student_id: r.studentId,
        group_id: r.groupId,
        group_name: r.groupName,
        surah: r.surah,
        start_date: r.startDate,
        end_date: r.endDate,
        status: r.status,
        progress_percentage: r.progressPercentage,
      })),
    });
  },
);

adminUsersRoutes.patch(
  "/enrollments/:id",
  requireSupervisorPermission("can_manage_students"),
  async (c) => {
    const actor = c.get("authUser");
    const enrollmentId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = updateEnrollmentStatusSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const existing = await db.query.enrollments.findFirst({
      where: eq(schema.enrollments.id, enrollmentId),
    });

    if (!existing) {
      return c.json(
        { error: "NOT_FOUND", message: "Enrollment not found." },
        404,
      );
    }

    const nextStatus = parsed.data.status;
    const nextEndDate =
      parsed.data.end_date !== undefined
        ? parsed.data.end_date
        : nextStatus === "active"
          ? null
          : existing.endDate;

    await db.batch([
      db
        .update(schema.enrollments)
        .set({
          status: nextStatus,
          endDate: nextEndDate,
        })
        .where(eq(schema.enrollments.id, enrollmentId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action:
          nextStatus === "cancelled"
            ? "cancel_enrollment"
            : "reactivate_enrollment",
        detailsJson: {
          enrollmentId,
          studentId: existing.studentId,
          groupId: existing.groupId,
          previousStatus: existing.status,
          newStatus: nextStatus,
        },
      }),
    ]);

    return c.json({
      ok: true,
      enrollment: {
        id: enrollmentId,
        student_id: existing.studentId,
        group_id: existing.groupId,
        status: nextStatus,
        end_date: nextEndDate,
      },
    });
  },
);

// ============================================================================
// Teachers Management (/api/admin/teachers)
// ============================================================================

adminUsersRoutes.get("/teachers", requireRole("admin"), async (c) => {
  const statusParam = c.req.query("status");
  let statusFilter: "pending" | "active" | "suspended" | undefined;

  if (statusParam) {
    const parsedStatus = userStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return c.json(
        { error: "VALIDATION_ERROR", message: "Invalid status filter." },
        400,
      );
    }
    statusFilter = parsedStatus.data;
  }

  const db = createDb(c.env.DB);
  const teachers = await db.query.users.findMany({
    where: statusFilter
      ? and(
          eq(schema.users.role, "teacher"),
          eq(schema.users.status, statusFilter),
        )
      : eq(schema.users.role, "teacher"),
    orderBy: [desc(schema.users.createdAt)],
  });

  const teacherIds = teachers.map((t) => t.id);
  const profiles =
    teacherIds.length > 0
      ? await db.query.teacherProfiles.findMany({
          where: inArray(schema.teacherProfiles.userId, teacherIds),
        })
      : [];

  const profileMap = new Map(profiles.map((p) => [p.userId, p]));

  return c.json({
    teachers: teachers.map((t) => {
      const profile = profileMap.get(t.id);
      return {
        ...formatUser(t),
        profile: profile
          ? {
              id: profile.id,
              job: profile.job,
              memorization_details: profile.memorizationDetails,
              bio: profile.bio,
              payout_type: profile.payoutType,
              payout_value: profile.payoutValue,
            }
          : null,
      };
    }),
  });
});

adminUsersRoutes.patch(
  "/teachers/:id/status",
  requireRole("admin"),
  async (c) => {
    const actor = c.get("authUser");
    const teacherId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = teacherStatusUpdateSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const teacher = await db.query.users.findFirst({
      where: and(
        eq(schema.users.id, teacherId),
        eq(schema.users.role, "teacher"),
      ),
    });

    if (!teacher) {
      return c.json(
        { error: "NOT_FOUND", message: "Teacher not found." },
        404,
      );
    }

    await db.batch([
      db
        .update(schema.users)
        .set({ status: parsed.data.status })
        .where(eq(schema.users.id, teacherId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action:
          parsed.data.status === "active"
            ? "approve_teacher"
            : "suspend_teacher",
        detailsJson: {
          teacherId,
          previousStatus: teacher.status,
          newStatus: parsed.data.status,
          reason: parsed.data.reason ?? null,
        },
      }),
    ]);

    return c.json({
      ok: true,
      teacher_id: teacherId,
      status: parsed.data.status,
    });
  },
);

adminUsersRoutes.patch(
  "/teachers/:id/payout",
  requireRole("admin"),
  async (c) => {
    const actor = c.get("authUser");
    const teacherId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = teacherPayoutSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const teacher = await db.query.users.findFirst({
      where: and(
        eq(schema.users.id, teacherId),
        eq(schema.users.role, "teacher"),
      ),
      columns: { id: true },
    });

    if (!teacher) {
      return c.json(
        { error: "NOT_FOUND", message: "Teacher not found." },
        404,
      );
    }

    const existingProfile = await db.query.teacherProfiles.findFirst({
      where: eq(schema.teacherProfiles.userId, teacherId),
    });

    const { payout_type, payout_value } = parsed.data;
    const profileId = existingProfile?.id ?? crypto.randomUUID();

    if (existingProfile) {
      await db.batch([
        db
          .update(schema.teacherProfiles)
          .set({
            payoutType: payout_type,
            payoutValue: payout_value,
          })
          .where(eq(schema.teacherProfiles.id, existingProfile.id)),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "update_teacher_payout",
          detailsJson: {
            teacherId,
            payoutType: payout_type,
            payoutValue: payout_value,
          },
        }),
      ]);
    } else {
      await db.batch([
        db.insert(schema.teacherProfiles).values({
          id: profileId,
          userId: teacherId,
          payoutType: payout_type,
          payoutValue: payout_value,
        }),
        db.insert(schema.auditLogs).values({
          id: crypto.randomUUID(),
          userId: actor.id,
          action: "update_teacher_payout",
          detailsJson: {
            teacherId,
            payoutType: payout_type,
            payoutValue: payout_value,
          },
        }),
      ]);
    }

    return c.json({
      ok: true,
      teacher_id: teacherId,
      payout_type,
      payout_value,
    });
  },
);

// ============================================================================
// Supervisors & Granular Permissions (/api/admin/supervisors)
// ============================================================================

adminUsersRoutes.get("/supervisors", requireRole("admin"), async (c) => {
  const db = createDb(c.env.DB);
  const supervisors = await db.query.users.findMany({
    where: eq(schema.users.role, "supervisor"),
    orderBy: [desc(schema.users.createdAt)],
  });

  const ids = supervisors.map((s) => s.id);
  const perms =
    ids.length > 0
      ? await db.query.supervisorPermissions.findMany({
          where: inArray(schema.supervisorPermissions.supervisorId, ids),
        })
      : [];
  const permMap = new Map(perms.map((p) => [p.supervisorId, p]));

  return c.json({
    supervisors: supervisors.map((s) => {
      const p = permMap.get(s.id);
      return {
        ...formatUser(s),
        permissions: p
          ? formatPermissions(p)
          : {
              can_manage_payments: false,
              can_manage_students: false,
              can_reset_devices: false,
              can_manage_tickets: false,
              can_manage_content: false,
            },
      };
    }),
  });
});

adminUsersRoutes.post("/supervisors", requireRole("admin"), async (c) => {
  const actor = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = createSupervisorSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const data = parsed.data;
  const email = data.email.toLowerCase();
  const db = createDb(c.env.DB);

  const existing = await db.query.users.findFirst({
    where: eq(schema.users.email, email),
    columns: { id: true },
  });
  if (existing) {
    return c.json(
      { error: "EMAIL_EXISTS", message: "Email is already registered." },
      409,
    );
  }

  const supervisorId = crypto.randomUUID();
  const permId = crypto.randomUUID();
  const passwordHash = await hashPassword(data.password);

  await db.batch([
    db.insert(schema.users).values({
      id: supervisorId,
      name: data.name,
      email,
      passwordHash,
      phone: data.phone,
      whatsapp: data.whatsapp ?? null,
      role: "supervisor",
      gender: data.gender,
      ageGroup: data.age_group,
      status: data.status,
    }),
    db.insert(schema.supervisorPermissions).values({
      id: permId,
      supervisorId,
      canManagePayments: data.permissions.can_manage_payments ?? false,
      canManageStudents: data.permissions.can_manage_students ?? false,
      canResetDevices: data.permissions.can_reset_devices ?? false,
      canManageTickets: data.permissions.can_manage_tickets ?? false,
      canManageContent: data.permissions.can_manage_content ?? false,
    }),
    db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "create_supervisor",
      detailsJson: {
        supervisorId,
        email,
        permissions: data.permissions,
      },
    }),
  ]);

  const created = await db.query.users.findFirst({
    where: eq(schema.users.id, supervisorId),
  });
  const createdPerms = await db.query.supervisorPermissions.findFirst({
    where: eq(schema.supervisorPermissions.supervisorId, supervisorId),
  });

  return c.json(
    {
      ok: true,
      supervisor: created
        ? {
            ...formatUser(created),
            permissions: createdPerms ? formatPermissions(createdPerms) : null,
          }
        : null,
    },
    201,
  );
});

adminUsersRoutes.patch("/supervisors/:id", requireRole("admin"), async (c) => {
  const actor = c.get("authUser");
  const supervisorId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = updateSupervisorSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const existing = await db.query.users.findFirst({
    where: and(
      eq(schema.users.id, supervisorId),
      eq(schema.users.role, "supervisor"),
    ),
  });

  if (!existing) {
    return c.json(
      { error: "NOT_FOUND", message: "Supervisor not found." },
      404,
    );
  }

  const data = parsed.data;
  if (data.email && data.email.toLowerCase() !== existing.email.toLowerCase()) {
    const emailOwner = await db.query.users.findFirst({
      where: eq(schema.users.email, data.email.toLowerCase()),
      columns: { id: true },
    });
    if (emailOwner && emailOwner.id !== supervisorId) {
      return c.json(
        { error: "EMAIL_EXISTS", message: "Email is already in use." },
        409,
      );
    }
  }

  const passwordHash = data.password
    ? await hashPassword(data.password)
    : undefined;

  const hasUserUpdates =
    data.name !== undefined ||
    data.email !== undefined ||
    passwordHash !== undefined ||
    data.phone !== undefined ||
    data.whatsapp !== undefined ||
    data.gender !== undefined ||
    data.age_group !== undefined ||
    data.status !== undefined;

  if (hasUserUpdates) {
    await db
      .update(schema.users)
      .set({
        ...(data.name !== undefined ? { name: data.name } : {}),
        ...(data.email !== undefined
          ? { email: data.email.toLowerCase() }
          : {}),
        ...(passwordHash !== undefined ? { passwordHash } : {}),
        ...(data.phone !== undefined ? { phone: data.phone } : {}),
        ...(data.whatsapp !== undefined ? { whatsapp: data.whatsapp } : {}),
        ...(data.gender !== undefined ? { gender: data.gender } : {}),
        ...(data.age_group !== undefined ? { ageGroup: data.age_group } : {}),
        ...(data.status !== undefined ? { status: data.status } : {}),
      })
      .where(eq(schema.users.id, supervisorId));
  }

  if (data.permissions) {
    const existingPerm = await db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, supervisorId),
    });

    if (existingPerm) {
      await db
        .update(schema.supervisorPermissions)
        .set({
          ...(data.permissions.can_manage_payments !== undefined
            ? { canManagePayments: data.permissions.can_manage_payments }
            : {}),
          ...(data.permissions.can_manage_students !== undefined
            ? { canManageStudents: data.permissions.can_manage_students }
            : {}),
          ...(data.permissions.can_reset_devices !== undefined
            ? { canResetDevices: data.permissions.can_reset_devices }
            : {}),
          ...(data.permissions.can_manage_tickets !== undefined
            ? { canManageTickets: data.permissions.can_manage_tickets }
            : {}),
          ...(data.permissions.can_manage_content !== undefined
            ? { canManageContent: data.permissions.can_manage_content }
            : {}),
        })
        .where(eq(schema.supervisorPermissions.supervisorId, supervisorId));
    } else {
      await db.insert(schema.supervisorPermissions).values({
        id: crypto.randomUUID(),
        supervisorId,
        canManagePayments: data.permissions.can_manage_payments ?? false,
        canManageStudents: data.permissions.can_manage_students ?? false,
        canResetDevices: data.permissions.can_reset_devices ?? false,
        canManageTickets: data.permissions.can_manage_tickets ?? false,
        canManageContent: data.permissions.can_manage_content ?? false,
      });
    }
  }

  await db.insert(schema.auditLogs).values({
    id: crypto.randomUUID(),
    userId: actor.id,
    action: "update_supervisor",
    detailsJson: {
      supervisorId,
      updatedFields: Object.keys(data),
    },
  });

  const [updatedUser, updatedPerms] = await Promise.all([
    db.query.users.findFirst({ where: eq(schema.users.id, supervisorId) }),
    db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, supervisorId),
    }),
  ]);

  return c.json({
    ok: true,
    supervisor: updatedUser
      ? {
          ...formatUser(updatedUser),
          permissions: updatedPerms ? formatPermissions(updatedPerms) : null,
        }
      : null,
  });
});

adminUsersRoutes.put(
  "/supervisors/:id/permissions",
  requireRole("admin"),
  async (c) => {
    const actor = c.get("authUser");
    const supervisorId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = permissionsInputSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const existing = await db.query.users.findFirst({
      where: and(
        eq(schema.users.id, supervisorId),
        eq(schema.users.role, "supervisor"),
      ),
      columns: { id: true },
    });

    if (!existing) {
      return c.json(
        { error: "NOT_FOUND", message: "Supervisor not found." },
        404,
      );
    }

    const p = parsed.data;
    const existingPerm = await db.query.supervisorPermissions.findFirst({
      where: eq(schema.supervisorPermissions.supervisorId, supervisorId),
    });

    const nextValues = {
      canManagePayments: p.can_manage_payments ?? false,
      canManageStudents: p.can_manage_students ?? false,
      canResetDevices: p.can_reset_devices ?? false,
      canManageTickets: p.can_manage_tickets ?? false,
      canManageContent: p.can_manage_content ?? false,
    };

    if (existingPerm) {
      await db
        .update(schema.supervisorPermissions)
        .set(nextValues)
        .where(eq(schema.supervisorPermissions.supervisorId, supervisorId));
    } else {
      await db.insert(schema.supervisorPermissions).values({
        id: crypto.randomUUID(),
        supervisorId,
        ...nextValues,
      });
    }

    await db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "update_supervisor_permissions",
      detailsJson: {
        supervisorId,
        permissions: formatPermissions(nextValues),
      },
    });

    return c.json({
      ok: true,
      supervisor_id: supervisorId,
      permissions: formatPermissions(nextValues),
    });
  },
);

adminUsersRoutes.delete("/supervisors/:id", requireRole("admin"), async (c) => {
  const actor = c.get("authUser");
  const supervisorId = c.req.param("id");
  const db = createDb(c.env.DB);

  const existing = await db.query.users.findFirst({
    where: and(
      eq(schema.users.id, supervisorId),
      eq(schema.users.role, "supervisor"),
    ),
    columns: { id: true, email: true },
  });

  if (!existing) {
    return c.json(
      { error: "NOT_FOUND", message: "Supervisor not found." },
      404,
    );
  }

  await db.batch([
    db.delete(schema.users).where(eq(schema.users.id, supervisorId)),
    db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: actor.id,
      action: "delete_supervisor",
      detailsJson: { supervisorId, email: existing.email },
    }),
  ]);

  return c.json({
    ok: true,
    message: "Supervisor deleted successfully.",
    supervisor_id: supervisorId,
  });
});
