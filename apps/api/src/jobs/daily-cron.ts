import { and, eq, gte, inArray, isNotNull, lt, ne, or } from "drizzle-orm";
import { platformConfig, type WorkerEnv } from "@config/platform.config";
import { createDb, schema } from "@/db";
import { createEmailService } from "@/services/email";
import { createFcmService } from "@/services/fcm";

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const R2_DELETE_BATCH_SIZE = 500;

export interface DailyCronResult {
  renewalRemindersSent: number;
  inactiveGroupsCount: number;
  absentStudentsCount: number;
  audioObjectsDeleted: number;
  recitationsCleaned: number;
}

export async function runDailyCronJob(env: WorkerEnv): Promise<DailyCronResult> {
  const db = createDb(env.DB);
  const fcm = createFcmService(env);
  const email = createEmailService(env);
  const now = new Date();
  const nowMs = now.getTime();

  // ==========================================================================
  // 1. Renewal Reminders (active enrollments expiring within 3 days)
  // ==========================================================================
  let renewalRemindersSent = 0;
  const activeEnrollments = await db
    .select({
      enrollmentId: schema.enrollments.id,
      studentId: schema.enrollments.studentId,
      groupId: schema.enrollments.groupId,
      endDate: schema.enrollments.endDate,
      studentName: schema.users.name,
      studentEmail: schema.users.email,
      studentFcmToken: schema.users.fcmToken,
      groupName: schema.groups.name,
    })
    .from(schema.enrollments)
    .innerJoin(schema.users, eq(schema.enrollments.studentId, schema.users.id))
    .innerJoin(
      schema.groups,
      eq(schema.enrollments.groupId, schema.groups.id),
    )
    .where(
      and(
        eq(schema.enrollments.status, "active"),
        isNotNull(schema.enrollments.endDate),
      ),
    );

  const expiringEnrollments = activeEnrollments.filter((row) => {
    if (!row.endDate) return false;
    const endMs = Date.parse(row.endDate);
    if (!Number.isFinite(endMs)) return false;
    const diffDays = (endMs - nowMs) / MS_PER_DAY;
    return diffDays >= 0 && diffDays <= 3;
  });

  for (const item of expiringEnrollments) {
    const groupLabel = item.groupName || "الحلقة";
    const title = "تذكير بتجديد الاشتراك";
    const body = `اشتراكك في ${groupLabel} سينتهي خلال 3 أيام. يرجى التجديد لضمان استمرار المتابعة.`;

    const tasks: Promise<unknown>[] = [];
    if (item.studentFcmToken) {
      tasks.push(
        fcm
          .sendToToken({
            token: item.studentFcmToken,
            title,
            body,
            data: {
              type: "renewal_reminder",
              enrollmentId: item.enrollmentId,
              groupId: item.groupId,
            },
          })
          .catch(() => {}),
      );
    }

    if (item.studentEmail) {
      tasks.push(
        email
          .sendEmail({
            to: item.studentEmail,
            subject: `${title} - ${platformConfig.appName}`,
            text: `مرحباً ${item.studentName}،\n\n${body}`,
            html: `<div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.6;"><p>مرحباً ${item.studentName}،</p><p>${body}</p></div>`,
          })
          .catch(() => {}),
      );
    }

    await Promise.all(tasks);
    renewalRemindersSent++;
  }

  // ==========================================================================
  // 2. Operational Alerts (inactive groups 7+ days & absent students)
  // ==========================================================================
  const sevenDaysAgo = new Date(nowMs - 7 * MS_PER_DAY);
  const sevenDaysAgoIso = sevenDaysAgo.toISOString();
  const sevenDaysAgoDate = sevenDaysAgoIso.slice(0, 10);

  const [activeGroups, recentLectures, recentAbsences] = await Promise.all([
    db.query.groups.findMany({
      where: eq(schema.groups.status, "active"),
      columns: { id: true, name: true },
    }),
    db.query.lectures.findMany({
      where: gte(schema.lectures.scheduledAt, sevenDaysAgoIso),
      columns: { groupId: true },
    }),
    db.query.attendanceAndNotes.findMany({
      where: and(
        eq(schema.attendanceAndNotes.status, "absent"),
        gte(schema.attendanceAndNotes.date, sevenDaysAgoDate),
      ),
      columns: { studentId: true, groupId: true },
    }),
  ]);

  const activeGroupIdsWithLectures = new Set(
    recentLectures.map((l) => l.groupId),
  );
  const inactiveGroups = activeGroups.filter(
    (g) => !activeGroupIdsWithLectures.has(g.id),
  );

  const absenceCounts = new Map<string, number>();
  for (const a of recentAbsences) {
    absenceCounts.set(a.studentId, (absenceCounts.get(a.studentId) ?? 0) + 1);
  }
  const frequentAbsentStudentIds = Array.from(absenceCounts.entries())
    .filter(([, count]) => count >= 2)
    .map(([studentId]) => studentId);

  if (inactiveGroups.length > 0 || frequentAbsentStudentIds.length > 0) {
    const [admins, supervisorsWithPerms] = await Promise.all([
      db.query.users.findMany({
        where: and(
          eq(schema.users.role, "admin"),
          eq(schema.users.status, "active"),
        ),
        columns: { id: true, email: true, fcmToken: true },
      }),
      db
        .select({
          id: schema.users.id,
          email: schema.users.email,
          fcmToken: schema.users.fcmToken,
          canManageStudents: schema.supervisorPermissions.canManageStudents,
          canManageContent: schema.supervisorPermissions.canManageContent,
        })
        .from(schema.users)
        .innerJoin(
          schema.supervisorPermissions,
          eq(schema.users.id, schema.supervisorPermissions.supervisorId),
        )
        .where(
          and(
            eq(schema.users.role, "supervisor"),
            eq(schema.users.status, "active"),
          ),
        ),
    ]);

    const relevantSupervisors = supervisorsWithPerms.filter(
      (s) => s.canManageStudents || s.canManageContent,
    );

    const fcmTokens = [
      ...admins.map((a) => a.fcmToken),
      ...relevantSupervisors.map((s) => s.fcmToken),
    ].filter((t): t is string => Boolean(t));

    const alertBody = `تنبيه تشغيلي: ${inactiveGroups.length} حلقات بدون محاضرات منذ 7 أيام، و ${frequentAbsentStudentIds.length} طلاب متغيبين بشكل متكرر.`;

    if (fcmTokens.length > 0) {
      await fcm
        .sendToTokens({
          tokens: fcmTokens,
          title: "تنبيهات المتابعة اليومية",
          body: alertBody,
          data: {
            type: "operational_alert",
            inactiveGroupsCount: String(inactiveGroups.length),
            absentStudentsCount: String(frequentAbsentStudentIds.length),
          },
        })
        .catch(() => {});
    }

    await db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: null,
      action: "daily_cron_operational_alerts",
      detailsJson: {
        inactiveGroupIds: inactiveGroups.map((g) => g.id),
        frequentAbsentStudentIds,
      },
    });
  }

  // ==========================================================================
  // 3. Audio Retention Cleanup
  // ==========================================================================
  const retentionSetting = await db.query.systemSettings.findFirst({
    where: eq(schema.systemSettings.key, "audio_retention_days"),
  });
  const parsedDays = retentionSetting ? Number(retentionSetting.value) : NaN;
  const retentionDays =
    Number.isInteger(parsedDays) && parsedDays > 0
      ? parsedDays
      : platformConfig.storage.defaultAudioRetentionDays;

  const cutoffIso = new Date(nowMs - retentionDays * MS_PER_DAY).toISOString();

  const expiredRecitations = await db.query.recitations.findMany({
    where: and(
      lt(schema.recitations.createdAt, cutoffIso),
      or(
        ne(schema.recitations.studentAudioR2Key, ""),
        isNotNull(schema.recitations.teacherReplyAudioR2Key),
      ),
    ),
    columns: {
      id: true,
      studentAudioR2Key: true,
      teacherReplyAudioR2Key: true,
    },
  });

  const keysToDelete: string[] = [];
  const recitationIdsToClean: string[] = [];

  for (const r of expiredRecitations) {
    recitationIdsToClean.push(r.id);
    if (r.studentAudioR2Key) {
      keysToDelete.push(r.studentAudioR2Key);
    }
    if (r.teacherReplyAudioR2Key) {
      keysToDelete.push(r.teacherReplyAudioR2Key);
    }
  }

  for (let i = 0; i < keysToDelete.length; i += R2_DELETE_BATCH_SIZE) {
    const batch = keysToDelete.slice(i, i + R2_DELETE_BATCH_SIZE);
    await env.MEDIA_BUCKET.delete(batch);
  }

  if (recitationIdsToClean.length > 0) {
    for (let i = 0; i < recitationIdsToClean.length; i += 100) {
      const idBatch = recitationIdsToClean.slice(i, i + 100);
      await db
        .update(schema.recitations)
        .set({
          studentAudioR2Key: "",
          teacherReplyAudioR2Key: null,
        })
        .where(inArray(schema.recitations.id, idBatch));
    }

    await db.insert(schema.auditLogs).values({
      id: crypto.randomUUID(),
      userId: null,
      action: "daily_cron_audio_cleanup",
      detailsJson: {
        retentionDays,
        cutoffIso,
        deletedKeysCount: keysToDelete.length,
        recitationsCleaned: recitationIdsToClean.length,
      },
    });
  }

  return {
    renewalRemindersSent,
    inactiveGroupsCount: inactiveGroups.length,
    absentStudentsCount: frequentAbsentStudentIds.length,
    audioObjectsDeleted: keysToDelete.length,
    recitationsCleaned: recitationIdsToClean.length,
  };
}
