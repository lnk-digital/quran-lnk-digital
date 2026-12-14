import { sql } from "drizzle-orm";
import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// ============================================================================
// Shared JSON Types
// ============================================================================

export type ExamQuestion =
  | {
      id: string;
      type: "mcq";
      prompt: string;
      options: string[];
      correctOptionIndex: number;
      points: number;
    }
  | {
      id: string;
      type: "essay";
      prompt: string;
      maxWords?: number;
      points: number;
    }
  | {
      id: string;
      type: "audio";
      prompt: string;
      referenceAudioR2Key?: string;
      maxDurationSeconds?: number;
      points: number;
    };

export interface ExamAnswer {
  questionId: string;
  selectedOptionIndex?: number;
  essayText?: string;
  audioR2Key?: string;
}

export interface TicketMessage {
  id: string;
  senderId: string;
  senderRole: "student" | "supervisor" | "admin";
  body: string;
  attachmentR2Key?: string;
  createdAt: string;
}

// ============================================================================
// 1. Users & Access Control
// ============================================================================

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  phone: text("phone").notNull(),
  whatsapp: text("whatsapp"),
  role: text("role", {
    enum: ["student", "teacher", "supervisor", "admin"],
  })
    .notNull()
    .default("student"),
  gender: text("gender", { enum: ["male", "female"] }).notNull(),
  ageGroup: text("age_group", { enum: ["adult", "child"] })
    .notNull()
    .default("adult"),
  status: text("status", { enum: ["pending", "active", "suspended"] })
    .notNull()
    .default("pending"),
  deviceId: text("device_id"),
  fcmToken: text("fcm_token"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const supervisorPermissions = sqliteTable("supervisor_permissions", {
  id: text("id").primaryKey(),
  supervisorId: text("supervisor_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  canManagePayments: integer("can_manage_payments", { mode: "boolean" })
    .notNull()
    .default(false),
  canManageStudents: integer("can_manage_students", { mode: "boolean" })
    .notNull()
    .default(false),
  canResetDevices: integer("can_reset_devices", { mode: "boolean" })
    .notNull()
    .default(false),
  canManageTickets: integer("can_manage_tickets", { mode: "boolean" })
    .notNull()
    .default(false),
  canManageContent: integer("can_manage_content", { mode: "boolean" })
    .notNull()
    .default(false),
});

export const teacherProfiles = sqliteTable("teacher_profiles", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  job: text("job"),
  memorizationDetails: text("memorization_details"),
  bio: text("bio"),
  payoutType: text("payout_type", {
    enum: ["percentage", "fixed_per_student", "fixed_per_group"],
  })
    .notNull()
    .default("percentage"),
  payoutValue: real("payout_value").notNull().default(0),
});

// ============================================================================
// 2. Groups & Enrollments
// ============================================================================

export const groups = sqliteTable("groups", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  surah: text("surah").notNull(),
  teacherId: text("teacher_id").references(() => users.id, {
    onDelete: "set null",
  }),
  category: text("category", { enum: ["men", "women", "children"] }).notNull(),
  maxStudents: integer("max_students").notNull().default(20),
  price: real("price").notNull().default(0),
  whatsappLink: text("whatsapp_link"),
  status: text("status", { enum: ["active", "archived", "full"] })
    .notNull()
    .default("active"),
});

export const enrollments = sqliteTable("enrollments", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  startDate: text("start_date").notNull(),
  endDate: text("end_date"),
  status: text("status", { enum: ["active", "expired", "cancelled"] })
    .notNull()
    .default("active"),
  whatsappLinkViewed: integer("whatsapp_link_viewed", { mode: "boolean" })
    .notNull()
    .default(false),
  progressPercentage: real("progress_percentage").notNull().default(0),
});

// ============================================================================
// 3. Payments & Coupons
// ============================================================================

export const coupons = sqliteTable("coupons", {
  id: text("id").primaryKey(),
  code: text("code").notNull().unique(),
  discountType: text("discount_type", {
    enum: ["discount", "free_scholarship"],
  }).notNull(),
  value: real("value").notNull().default(0),
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  expiresAt: text("expires_at"),
});

export const payments = sqliteTable("payments", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  amount: real("amount").notNull(),
  couponId: text("coupon_id").references(() => coupons.id, {
    onDelete: "set null",
  }),
  paymentMethod: text("payment_method", {
    enum: ["vodafone_cash", "instapay"],
  }).notNull(),
  senderPhone: text("sender_phone").notNull(),
  receiptR2Key: text("receipt_r2_key").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  rejectionReason: text("rejection_reason"),
  reviewedBy: text("reviewed_by").references(() => users.id, {
    onDelete: "set null",
  }),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

// ============================================================================
// 4. Curriculum, Exams & Recitations
// ============================================================================

export const lectures = sqliteTable("lectures", {
  id: text("id").primaryKey(),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  videoR2Key: text("video_r2_key"),
  pdfR2Key: text("pdf_r2_key"),
  scheduledAt: text("scheduled_at"),
  status: text("status", { enum: ["draft", "published", "archived"] })
    .notNull()
    .default("draft"),
});

export const exams = sqliteTable("exams", {
  id: text("id").primaryKey(),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  scheduledAt: text("scheduled_at"),
  questionsJson: text("questions_json", { mode: "json" })
    .$type<ExamQuestion[]>()
    .notNull()
    .default([]),
});

export const examSubmissions = sqliteTable("exam_submissions", {
  id: text("id").primaryKey(),
  examId: text("exam_id")
    .notNull()
    .references(() => exams.id, { onDelete: "cascade" }),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  answersJson: text("answers_json", { mode: "json" })
    .$type<ExamAnswer[]>()
    .notNull()
    .default([]),
  autoScore: real("auto_score"),
  manualScore: real("manual_score"),
  teacherNotes: text("teacher_notes"),
  submittedAt: text("submitted_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const recitations = sqliteTable("recitations", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  studentAudioR2Key: text("student_audio_r2_key").notNull(),
  teacherReplyAudioR2Key: text("teacher_reply_audio_r2_key"),
  teacherReplyText: text("teacher_reply_text"),
  rating: integer("rating"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const attendanceAndNotes = sqliteTable("attendance_and_notes", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  status: text("status", { enum: ["present", "absent", "excused", "late"] })
    .notNull()
    .default("present"),
  memorizationAmount: text("memorization_amount"),
  revisionAmount: text("revision_amount"),
  rating: integer("rating"),
  privateNotes: text("private_notes"),
});

export const certificates = sqliteTable("certificates", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  groupId: text("group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  surahOrJuz: text("surah_or_juz").notNull(),
  pdfR2Key: text("pdf_r2_key").notNull(),
  issuedAt: text("issued_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

// ============================================================================
// 5. Support, Transfers, Events & System
// ============================================================================

export const supportTickets = sqliteTable("support_tickets", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  status: text("status", { enum: ["open", "in_progress", "resolved", "closed"] })
    .notNull()
    .default("open"),
  assignedSupervisorId: text("assigned_supervisor_id").references(
    () => users.id,
    { onDelete: "set null" },
  ),
  messagesJson: text("messages_json", { mode: "json" })
    .$type<TicketMessage[]>()
    .notNull()
    .default([]),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const groupTransferRequests = sqliteTable("group_transfer_requests", {
  id: text("id").primaryKey(),
  studentId: text("student_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  currentGroupId: text("current_group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  targetGroupId: text("target_group_id")
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" }),
  supervisorChecked: integer("supervisor_checked", { mode: "boolean" })
    .notNull()
    .default(false),
  adminApproved: integer("admin_approved", { mode: "boolean" })
    .notNull()
    .default(false),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
});

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  eventDate: text("event_date").notNull(),
  createdBy: text("created_by").references(() => users.id, {
    onDelete: "set null",
  }),
});

export const auditLogs = sqliteTable("audit_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  detailsJson: text("details_json", { mode: "json" })
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});

export const systemSettings = sqliteTable("system_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const playerLaunchTokens = sqliteTable("player_launch_tokens", {
  jti: text("jti").primaryKey(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  lectureId: text("lecture_id")
    .notNull()
    .references(() => lectures.id, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
  usedAt: text("used_at"),
  createdAt: text("created_at")
    .notNull()
    .default(sql`(CURRENT_TIMESTAMP)`),
});
