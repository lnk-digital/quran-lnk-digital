import { Hono } from "hono";
import { cors } from "hono/cors";
import { platformConfig, type WorkerEnv } from "@config/platform.config";
import { createDb } from "@/db";

const app = new Hono<{ Bindings: WorkerEnv }>();

app.use("*", cors());

app.get("/health", (c) => {
  const db = createDb(c.env.DB);
  return c.json({
    ok: true,
    service: platformConfig.appName,
    hasDb: Boolean(db),
    hasBucket: Boolean(c.env.MEDIA_BUCKET),
  });
});

export default app;
