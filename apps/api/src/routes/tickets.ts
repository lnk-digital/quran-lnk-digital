import { and, desc, eq, isNull, or, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import type { TicketMessage } from "@/db/schema";
import { requireAuth } from "@/middleware/auth";
import { requireRole, requireSupervisorPermission } from "@/middleware/rbac";
import { createFcmService } from "@/services/fcm";
import type { AppEnv, AuthUser } from "@/types/app";

const ticketStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "closed",
]);

const createTicketSchema = z.object({
  title: z.string().trim().min(3).max(200),
  body: z.string().trim().min(1).max(4000),
  attachment_r2_key: z.string().trim().min(1).max(500).optional(),
});

const replyTicketSchema = z
  .object({
    body: z.string().trim().min(1).max(4000).optional(),
    canned_response_id: z.string().trim().min(1).max(120).optional(),
    attachment_r2_key: z.string().trim().min(1).max(500).optional(),
  })
  .refine(
    (val) => Boolean(val.body) || Boolean(val.canned_response_id),
    { message: "Either body or canned_response_id must be provided." },
  );

const updateTicketStatusSchema = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
});

interface CannedResponseItem {
  id: string;
  title: string;
  body: string;
}

async function isTicketStaff(
  db: ReturnType<typeof createDb>,
  user: AuthUser,
): Promise<boolean> {
  if (user.role === "admin") return true;
  if (user.role !== "supervisor") return false;

  const perms = await db.query.supervisorPermissions.findFirst({
    where: eq(schema.supervisorPermissions.supervisorId, user.id),
    columns: { canManageTickets: true },
  });
  return Boolean(perms?.canManageTickets);
}

function formatTicket(t: {
  id: string;
  studentId: string;
  title: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  assignedSupervisorId: string | null;
  messagesJson: TicketMessage[];
  createdAt: string;
}) {
  return {
    id: t.id,
    student_id: t.studentId,
    title: t.title,
    status: t.status,
    assigned_supervisor_id: t.assignedSupervisorId,
    messages: t.messagesJson,
    created_at: t.createdAt,
  };
}

export const ticketRoutes = new Hono<AppEnv>();

ticketRoutes.use("*", requireAuth);

ticketRoutes.get("/", async (c) => {
  const user = c.get("authUser");
  const db = createDb(c.env.DB);
  const statusParam = c.req.query("status");
  const assignedTo = c.req.query("assigned_to");

  const conditions: SQL[] = [];

  if (user.role === "student") {
    conditions.push(eq(schema.supportTickets.studentId, user.id));
  } else {
    const allowed = await isTicketStaff(db, user);
    if (!allowed) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You do not have permission to view support tickets.",
        },
        403,
      );
    }

    if (assignedTo === "me") {
      conditions.push(eq(schema.supportTickets.assignedSupervisorId, user.id));
    } else if (assignedTo === "unassigned") {
      conditions.push(isNull(schema.supportTickets.assignedSupervisorId));
    } else if (assignedTo) {
      conditions.push(
        eq(schema.supportTickets.assignedSupervisorId, assignedTo),
      );
    }
  }

  if (statusParam) {
    const parsedStatus = ticketStatusSchema.safeParse(statusParam);
    if (!parsedStatus.success) {
      return c.json(
        { error: "VALIDATION_ERROR", message: "Invalid status filter." },
        400,
      );
    }
    conditions.push(eq(schema.supportTickets.status, parsedStatus.data));
  }

  const rows = await db.query.supportTickets.findMany({
    where: conditions.length > 0 ? and(...conditions) : undefined,
    orderBy: [desc(schema.supportTickets.createdAt)],
  });

  return c.json({
    tickets: rows.map(formatTicket),
  });
});

ticketRoutes.post("/", requireRole("student"), async (c) => {
  const user = c.get("authUser");
  const body = await c.req.json().catch(() => null);
  const parsed = createTicketSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const ticketId = crypto.randomUUID();
  const initialMessage: TicketMessage = {
    id: crypto.randomUUID(),
    senderId: user.id,
    senderRole: "student",
    body: parsed.data.body,
    ...(parsed.data.attachment_r2_key
      ? { attachmentR2Key: parsed.data.attachment_r2_key }
      : {}),
    createdAt: new Date().toISOString(),
  };

  const db = createDb(c.env.DB);
  await db.insert(schema.supportTickets).values({
    id: ticketId,
    studentId: user.id,
    title: parsed.data.title,
    status: "open",
    messagesJson: [initialMessage],
  });

  const created = await db.query.supportTickets.findFirst({
    where: eq(schema.supportTickets.id, ticketId),
  });

  return c.json(
    {
      ok: true,
      ticket: created ? formatTicket(created) : null,
    },
    201,
  );
});

ticketRoutes.get("/:id", async (c) => {
  const user = c.get("authUser");
  const ticketId = c.req.param("id");
  const db = createDb(c.env.DB);

  const ticket = await db.query.supportTickets.findFirst({
    where: eq(schema.supportTickets.id, ticketId),
  });

  if (!ticket) {
    return c.json({ error: "NOT_FOUND", message: "Ticket not found." }, 404);
  }

  if (user.role === "student") {
    if (ticket.studentId !== user.id) {
      return c.json(
        { error: "FORBIDDEN", message: "You can only view your own tickets." },
        403,
      );
    }
  } else {
    const allowed = await isTicketStaff(db, user);
    if (!allowed) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You do not have permission to view this ticket.",
        },
        403,
      );
    }
  }

  return c.json({ ticket: formatTicket(ticket) });
});

ticketRoutes.post(
  "/:id/claim",
  requireSupervisorPermission("can_manage_tickets"),
  async (c) => {
    const actor = c.get("authUser");
    const ticketId = c.req.param("id");
    const db = createDb(c.env.DB);

    const ticket = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    if (!ticket) {
      return c.json({ error: "NOT_FOUND", message: "Ticket not found." }, 404);
    }

    if (ticket.status === "closed") {
      return c.json(
        { error: "TICKET_CLOSED", message: "Cannot claim a closed ticket." },
        409,
      );
    }

    if (
      ticket.assignedSupervisorId &&
      ticket.assignedSupervisorId !== actor.id &&
      actor.role !== "admin"
    ) {
      return c.json(
        {
          error: "TICKET_ALREADY_CLAIMED",
          message: "Ticket is already claimed by another supervisor.",
          assigned_supervisor_id: ticket.assignedSupervisorId,
        },
        409,
      );
    }

    const nextStatus =
      ticket.status === "open" ? "in_progress" : ticket.status;

    const claimCondition =
      actor.role === "admin"
        ? eq(schema.supportTickets.id, ticketId)
        : and(
            eq(schema.supportTickets.id, ticketId),
            or(
              isNull(schema.supportTickets.assignedSupervisorId),
              eq(schema.supportTickets.assignedSupervisorId, actor.id),
            ),
          );

    await db.batch([
      db
        .update(schema.supportTickets)
        .set({
          assignedSupervisorId: actor.id,
          status: nextStatus,
        })
        .where(claimCondition),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "claim_ticket",
        detailsJson: {
          ticketId,
          previousSupervisorId: ticket.assignedSupervisorId,
          newSupervisorId: actor.id,
        },
      }),
    ]);

    const updated = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    if (
      updated &&
      updated.assignedSupervisorId &&
      updated.assignedSupervisorId !== actor.id
    ) {
      return c.json(
        {
          error: "TICKET_ALREADY_CLAIMED",
          message: "Ticket was claimed by another supervisor.",
          assigned_supervisor_id: updated.assignedSupervisorId,
        },
        409,
      );
    }

    return c.json({
      ok: true,
      ticket: updated ? formatTicket(updated) : null,
    });
  },
);

ticketRoutes.post("/:id/reply", async (c) => {
  const actor = c.get("authUser");
  const ticketId = c.req.param("id");
  const body = await c.req.json().catch(() => null);
  const parsed = replyTicketSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
      400,
    );
  }

  const db = createDb(c.env.DB);
  const ticket = await db.query.supportTickets.findFirst({
    where: eq(schema.supportTickets.id, ticketId),
  });

  if (!ticket) {
    return c.json({ error: "NOT_FOUND", message: "Ticket not found." }, 404);
  }

  if (ticket.status === "closed") {
    return c.json(
      { error: "TICKET_CLOSED", message: "Cannot reply to a closed ticket." },
      409,
    );
  }

  const isStudent = actor.role === "student";
  if (isStudent) {
    if (ticket.studentId !== actor.id) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You can only reply to your own tickets.",
        },
        403,
      );
    }
  } else {
    const allowed = await isTicketStaff(db, actor);
    if (!allowed) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "You do not have permission to reply to tickets.",
        },
        403,
      );
    }

    if (
      ticket.assignedSupervisorId &&
      ticket.assignedSupervisorId !== actor.id &&
      actor.role !== "admin"
    ) {
      return c.json(
        {
          error: "TICKET_CLAIMED_BY_OTHER",
          message:
            "This ticket is claimed by another supervisor. Only they or an admin can reply.",
        },
        409,
      );
    }
  }

  let messageBody = parsed.data.body ?? "";
  if (parsed.data.canned_response_id) {
    if (isStudent) {
      return c.json(
        {
          error: "FORBIDDEN",
          message: "Only staff can use canned responses.",
        },
        403,
      );
    }

    const cannedSetting = await db.query.systemSettings.findFirst({
      where: eq(schema.systemSettings.key, "canned_responses"),
    });

    let cannedList: CannedResponseItem[] = [];
    if (cannedSetting?.value) {
      try {
        const parsedJson = JSON.parse(cannedSetting.value);
        if (Array.isArray(parsedJson)) {
          cannedList = parsedJson as CannedResponseItem[];
        }
      } catch {
        cannedList = [];
      }
    }

    const match = cannedList.find(
      (item) => item.id === parsed.data.canned_response_id,
    );
    if (!match) {
      return c.json(
        {
          error: "NOT_FOUND",
          message: "Canned response not found.",
        },
        404,
      );
    }

    messageBody = messageBody ? `${match.body}\n\n${messageBody}` : match.body;
  }

  if (!messageBody.trim()) {
    return c.json(
      { error: "VALIDATION_ERROR", message: "Reply body cannot be empty." },
      400,
    );
  }

  const newMessage: TicketMessage = {
    id: crypto.randomUUID(),
    senderId: actor.id,
    senderRole: isStudent
      ? "student"
      : actor.role === "admin"
        ? "admin"
        : "supervisor",
    body: messageBody.trim(),
    ...(parsed.data.attachment_r2_key
      ? { attachmentR2Key: parsed.data.attachment_r2_key }
      : {}),
    createdAt: new Date().toISOString(),
  };

  const nextMessages = [...ticket.messagesJson, newMessage];
  const nextAssignedSupervisorId = isStudent
    ? ticket.assignedSupervisorId
    : (ticket.assignedSupervisorId ?? actor.id);

  let nextStatus = ticket.status;
  if (isStudent && ticket.status === "resolved") {
    nextStatus = "in_progress";
  } else if (!isStudent && ticket.status === "open") {
    nextStatus = "in_progress";
  }

  await db
    .update(schema.supportTickets)
    .set({
      messagesJson: nextMessages,
      assignedSupervisorId: nextAssignedSupervisorId,
      status: nextStatus,
    })
    .where(eq(schema.supportTickets.id, ticketId));

  // Best-effort push notification
  if (!isStudent) {
    const student = await db.query.users.findFirst({
      where: eq(schema.users.id, ticket.studentId),
      columns: { fcmToken: true },
    });
    if (student?.fcmToken) {
      const fcm = createFcmService(c.env);
      await fcm
        .sendToToken({
          token: student.fcmToken,
          title: "رد جديد على تذكرة الدعم",
          body: `تم الرد على تذكرتك: ${ticket.title}`,
          data: { type: "ticket_reply", ticketId },
        })
        .catch(() => {});
    }
  }

  const updated = await db.query.supportTickets.findFirst({
    where: eq(schema.supportTickets.id, ticketId),
  });

  return c.json({
    ok: true,
    ticket: updated ? formatTicket(updated) : null,
  });
});

ticketRoutes.post(
  "/:id/close",
  requireSupervisorPermission("can_manage_tickets"),
  async (c) => {
    const actor = c.get("authUser");
    const ticketId = c.req.param("id");
    const db = createDb(c.env.DB);

    const ticket = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    if (!ticket) {
      return c.json({ error: "NOT_FOUND", message: "Ticket not found." }, 404);
    }

    if (ticket.status === "closed") {
      return c.json({ ok: true, ticket: formatTicket(ticket) });
    }

    await db.batch([
      db
        .update(schema.supportTickets)
        .set({ status: "closed" })
        .where(eq(schema.supportTickets.id, ticketId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "close_ticket",
        detailsJson: { ticketId, previousStatus: ticket.status },
      }),
    ]);

    const updated = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    return c.json({
      ok: true,
      ticket: updated ? formatTicket(updated) : null,
    });
  },
);

ticketRoutes.patch(
  "/:id/status",
  requireSupervisorPermission("can_manage_tickets"),
  async (c) => {
    const actor = c.get("authUser");
    const ticketId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = updateTicketStatusSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const ticket = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    if (!ticket) {
      return c.json({ error: "NOT_FOUND", message: "Ticket not found." }, 404);
    }

    await db.batch([
      db
        .update(schema.supportTickets)
        .set({ status: parsed.data.status })
        .where(eq(schema.supportTickets.id, ticketId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "update_ticket_status",
        detailsJson: {
          ticketId,
          previousStatus: ticket.status,
          newStatus: parsed.data.status,
        },
      }),
    ]);

    const updated = await db.query.supportTickets.findFirst({
      where: eq(schema.supportTickets.id, ticketId),
    });

    return c.json({
      ok: true,
      ticket: updated ? formatTicket(updated) : null,
    });
  },
);
