import { asc, eq, gte } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { createDb, schema } from "@/db";
import { requireAuth } from "@/middleware/auth";
import { requireSupervisorPermission } from "@/middleware/rbac";
import type { AppEnv } from "@/types/app";

const createEventSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(4000).optional().nullable(),
  event_date: z.string().trim().min(4).max(64),
});

const updateEventSchema = z
  .object({
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(4000).optional().nullable(),
    event_date: z.string().trim().min(4).max(64).optional(),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "At least one field must be provided for update.",
  });

function formatEvent(e: {
  id: string;
  title: string;
  description: string | null;
  eventDate: string;
  createdBy: string | null;
}) {
  return {
    id: e.id,
    title: e.title,
    description: e.description,
    event_date: e.eventDate,
    created_by: e.createdBy,
  };
}

export const eventRoutes = new Hono<AppEnv>();

eventRoutes.use("*", requireAuth);

eventRoutes.get("/", async (c) => {
  const upcoming = c.req.query("upcoming") === "true";
  const db = createDb(c.env.DB);

  const rows = await db.query.events.findMany({
    where: upcoming
      ? gte(schema.events.eventDate, new Date().toISOString())
      : undefined,
    orderBy: [asc(schema.events.eventDate)],
  });

  return c.json({
    events: rows.map(formatEvent),
  });
});

eventRoutes.get("/:id", async (c) => {
  const eventId = c.req.param("id");
  const db = createDb(c.env.DB);

  const event = await db.query.events.findFirst({
    where: eq(schema.events.id, eventId),
  });

  if (!event) {
    return c.json({ error: "NOT_FOUND", message: "Event not found." }, 404);
  }

  return c.json({ event: formatEvent(event) });
});

eventRoutes.post(
  "/",
  requireSupervisorPermission("can_manage_content"),
  async (c) => {
    const actor = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = createEventSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const eventId = crypto.randomUUID();
    const db = createDb(c.env.DB);

    await db.batch([
      db.insert(schema.events).values({
        id: eventId,
        title: parsed.data.title,
        description: parsed.data.description ?? null,
        eventDate: parsed.data.event_date,
        createdBy: actor.id,
      }),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "create_event",
        detailsJson: {
          eventId,
          title: parsed.data.title,
          eventDate: parsed.data.event_date,
        },
      }),
    ]);

    const created = await db.query.events.findFirst({
      where: eq(schema.events.id, eventId),
    });

    return c.json(
      {
        ok: true,
        event: created ? formatEvent(created) : null,
      },
      201,
    );
  },
);

eventRoutes.patch(
  "/:id",
  requireSupervisorPermission("can_manage_content"),
  async (c) => {
    const actor = c.get("authUser");
    const eventId = c.req.param("id");
    const body = await c.req.json().catch(() => null);
    const parsed = updateEventSchema.safeParse(body);

    if (!parsed.success) {
      return c.json(
        { error: "VALIDATION_ERROR", details: parsed.error.flatten() },
        400,
      );
    }

    const db = createDb(c.env.DB);
    const existing = await db.query.events.findFirst({
      where: eq(schema.events.id, eventId),
    });

    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: "Event not found." }, 404);
    }

    const data = parsed.data;
    await db.batch([
      db
        .update(schema.events)
        .set({
          ...(data.title !== undefined ? { title: data.title } : {}),
          ...(data.description !== undefined
            ? { description: data.description }
            : {}),
          ...(data.event_date !== undefined
            ? { eventDate: data.event_date }
            : {}),
        })
        .where(eq(schema.events.id, eventId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "update_event",
        detailsJson: {
          eventId,
          updatedFields: Object.keys(data),
        },
      }),
    ]);

    const updated = await db.query.events.findFirst({
      where: eq(schema.events.id, eventId),
    });

    return c.json({
      ok: true,
      event: updated ? formatEvent(updated) : null,
    });
  },
);

eventRoutes.delete(
  "/:id",
  requireSupervisorPermission("can_manage_content"),
  async (c) => {
    const actor = c.get("authUser");
    const eventId = c.req.param("id");
    const db = createDb(c.env.DB);

    const existing = await db.query.events.findFirst({
      where: eq(schema.events.id, eventId),
      columns: { id: true, title: true },
    });

    if (!existing) {
      return c.json({ error: "NOT_FOUND", message: "Event not found." }, 404);
    }

    await db.batch([
      db.delete(schema.events).where(eq(schema.events.id, eventId)),
      db.insert(schema.auditLogs).values({
        id: crypto.randomUUID(),
        userId: actor.id,
        action: "delete_event",
        detailsJson: { eventId, title: existing.title },
      }),
    ]);

    return c.json({
      ok: true,
      message: "Event deleted successfully.",
      event_id: eventId,
    });
  },
);
