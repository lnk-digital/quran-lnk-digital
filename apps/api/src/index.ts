import { Hono } from "hono";
import { cors } from "hono/cors";
import { platformConfig } from "@config/platform.config";
import { createDb } from "@/db";
import { adminRoutes } from "@/routes/admin";
import { attendanceRoutes } from "@/routes/attendance";
import { authRoutes } from "@/routes/auth";
import { certificateRoutes } from "@/routes/certificates";
import { couponRoutes } from "@/routes/coupons";
import { enrollmentRoutes } from "@/routes/enrollments";
import { examSubmissionRoutes } from "@/routes/exam-submissions";
import { examRoutes } from "@/routes/exams";
import { groupRoutes } from "@/routes/groups";
import { lectureRoutes } from "@/routes/lectures";
import { paymentRoutes } from "@/routes/payments";
import { recitationRoutes } from "@/routes/recitations";
import { transferRoutes } from "@/routes/transfers";
import type { AppEnv } from "@/types/app";

const app = new Hono<AppEnv>();

app.use(
  "*",
  cors({
    origin: "*",
    allowHeaders: ["Content-Type", "Authorization", "x-device-id", "device_id"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  }),
);

app.get("/health", (c) => {
  const db = createDb(c.env.DB);
  return c.json({
    ok: true,
    service: platformConfig.appName,
    hasDb: Boolean(db),
    hasBucket: Boolean(c.env.MEDIA_BUCKET),
  });
});

app.route("/api/auth", authRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/groups", groupRoutes);
app.route("/api/payments", paymentRoutes);
app.route("/api/coupons", couponRoutes);
app.route("/api/enrollments", enrollmentRoutes);
app.route("/api/transfers", transferRoutes);
app.route("/api/lectures", lectureRoutes);
app.route("/api/recitations", recitationRoutes);
app.route("/api/exams", examRoutes);
app.route("/api/exam-submissions", examSubmissionRoutes);
app.route("/api/attendance", attendanceRoutes);
app.route("/api/certificates", certificateRoutes);

export default app;
