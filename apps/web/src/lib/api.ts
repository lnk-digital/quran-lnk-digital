import {
  computeFinanceSummary,
  DEMO_AUDIO_DATA_URL,
  DEMO_CERT_DATA_URL,
  loadMockDb,
  saveMockDb,
  type MockDatabase,
  type MockUserRecord,
} from "@/lib/mockDb";
import type {
  AuthUser,
  GradebookItem,
  GroupItem,
  SupervisorPermissions,
  UserRole,
} from "@/types/api";

const TOKEN_KEY = "quran_auth_token";
const DEVICE_ID_KEY = "quran_device_id";

export function getApiBaseUrl(): string {
  return "static://local";
}

export function getOrCreateDeviceId(): string {
  let id = localStorage.getItem(DEVICE_ID_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? `web-${crypto.randomUUID()}`
        : `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_KEY, id);
  }
  return id;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(message: string, status: number, code = "API_ERROR", details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  skipAuth?: boolean;
}

function stripPassword(u: MockUserRecord): AuthUser {
  const { password: _pw, ...rest } = u;
  return rest;
}

function getCurrentUser(db: MockDatabase): MockUserRecord | null {
  const token = getStoredToken();
  if (!token || !token.startsWith("mock-token:")) return null;
  const userId = token.replace("mock-token:", "");
  return db.users.find((u) => u.id === userId) ?? null;
}

function uid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function addAudit(db: MockDatabase, user: MockUserRecord | null, action: string, details: Record<string, unknown> | null) {
  db.auditLogs.unshift({
    id: uid("aud"),
    user_id: user?.id ?? null,
    user_name: user?.name ?? null,
    user_email: user?.email ?? null,
    user_role: user?.role ?? null,
    action,
    details,
    created_at: new Date().toISOString(),
  });
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  // Small natural delay for UI feedback
  await new Promise((r) => setTimeout(r, 90));

  const method = (options.method ?? "GET").toUpperCase();
  const [rawPath, queryStr] = path.split("?");
  const params = new URLSearchParams(queryStr ?? "");
  const body = (options.body ?? {}) as Record<string, any>;

  const db = loadMockDb();
  const currentUser = options.skipAuth ? null : getCurrentUser(db);

  // --- AUTH ---
  if (rawPath === "/api/auth/login" && method === "POST") {
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || (user.password !== password && password !== "demo")) {
      throw new ApiError("البريد الإلكتروني أو كلمة المرور غير صحيحة.", 401, "INVALID_CREDENTIALS");
    }
    if (user.status === "pending") {
      throw new ApiError("حسابك بانتظار موافقة إدارة المنصة.", 403, "ACCOUNT_PENDING");
    }
    if (user.status === "suspended") {
      throw new ApiError("تم إيقاف هذا الحساب. تواصل مع الإدارة.", 403, "ACCOUNT_SUSPENDED");
    }
    return {
      ok: true,
      token: `mock-token:${user.id}`,
      user: stripPassword(user),
    } as unknown as T;
  }

  if (rawPath === "/api/auth/me" && method === "GET") {
    if (!currentUser) throw new ApiError("غير مصرح", 401, "UNAUTHORIZED");
    return { ok: true, user: stripPassword(currentUser) } as unknown as T;
  }

  if (rawPath === "/api/auth/register/student" && method === "POST") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new ApiError("البريد الإلكتروني مسجل مسبقاً.", 409, "EMAIL_EXISTS");
    }
    const newUser: MockUserRecord = {
      id: uid("stu"),
      name: String(body.name ?? "طالب جديد"),
      email,
      password: String(body.password ?? "123456"),
      phone: String(body.phone ?? ""),
      whatsapp: body.whatsapp ? String(body.whatsapp) : null,
      role: "student",
      gender: body.gender === "female" ? "female" : "male",
      age_group: body.age_group === "child" ? "child" : "adult",
      status: "active",
      avatar_url: body.gender === "female" ? "/images/avatars/student-2.jpg" : "/images/avatars/student-1.jpg",
      created_at: new Date().toISOString(),
    };
    db.users.push(newUser);
    saveMockDb(db);
    return { ok: true, user: stripPassword(newUser) } as unknown as T;
  }

  if (rawPath === "/api/auth/register/teacher" && method === "POST") {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      throw new ApiError("البريد الإلكتروني مسجل مسبقاً.", 409, "EMAIL_EXISTS");
    }
    const newTeacher: MockUserRecord = {
      id: uid("tch"),
      name: String(body.name ?? "معلم جديد"),
      email,
      password: String(body.password ?? "123456"),
      phone: String(body.phone ?? ""),
      whatsapp: body.whatsapp ? String(body.whatsapp) : null,
      role: "teacher",
      gender: body.gender === "female" ? "female" : "male",
      age_group: "adult",
      status: "pending",
      avatar_url: body.gender === "female" ? "/images/avatars/teacher-3.jpg" : "/images/avatars/teacher-1.jpg",
      created_at: new Date().toISOString(),
    };
    db.users.push(newTeacher);
    db.teachers.push({
      ...stripPassword(newTeacher),
      profile: {
        id: uid("tp"),
        job: String(body.job ?? "معلم قرآن كريم"),
        memorization_details: String(body.memorization_details ?? ""),
        bio: String(body.bio ?? ""),
        payout_type: "percentage",
        payout_value: 70,
      },
    });
    saveMockDb(db);
    return { ok: true, user: stripPassword(newTeacher) } as unknown as T;
  }

  if (rawPath === "/api/auth/forgot-password" || rawPath === "/api/auth/reset-password") {
    return { ok: true } as unknown as T;
  }

  // --- GROUPS ---
  if (rawPath === "/api/groups/surahs" && method === "GET") {
    const map = new Map<string, number>();
    for (const g of db.groups.filter((x) => x.status === "active")) {
      map.set(g.surah, (map.get(g.surah) ?? 0) + 1);
    }
    const surahs = Array.from(map.entries()).map(([surah, group_count]) => ({ surah, group_count }));
    return { surahs } as unknown as T;
  }

  if (rawPath === "/api/groups" && method === "GET") {
    const teacherId = params.get("teacher_id");
    let groups = db.groups;
    if (teacherId) {
      groups = groups.filter((g) => g.teacher_id === teacherId);
    }
    return { groups } as unknown as T;
  }

  if (rawPath === "/api/groups" && method === "POST") {
    const newGroup: GroupItem = {
      id: uid("grp"),
      name: String(body.name ?? "حلقة جديدة"),
      surah: String(body.surah ?? "البقرة"),
      teacher_id: currentUser?.id ?? "tch-1",
      teacher_name: currentUser?.name ?? "معلم الحلقة",
      category: body.category ?? "men",
      max_students: Number(body.max_students ?? 20),
      enrolled_count: 0,
      available_spots: Number(body.max_students ?? 20),
      price: Number(body.price ?? 200),
      status: "active",
      whatsapp_link: body.whatsapp_link ?? "https://chat.whatsapp.com/DemoNewGroup",
      thumbnail_url: "/images/groups/quran-open.jpg",
    };
    db.groups.unshift(newGroup);
    saveMockDb(db);
    return { group: newGroup } as unknown as T;
  }

  const groupLecturesMatch = rawPath.match(/^\/api\/groups\/([^/]+)\/lectures$/);
  if (groupLecturesMatch && method === "GET") {
    const groupId = groupLecturesMatch[1];
    const lectures = db.lectures.filter((l) => l.group_id === groupId && l.status === "published");
    return { lectures } as unknown as T;
  }

  const groupBroadcastMatch = rawPath.match(/^\/api\/groups\/([^/]+)\/broadcast$/);
  if (groupBroadcastMatch && method === "POST") {
    const groupId = groupBroadcastMatch[1];
    const count = db.enrollments.filter((e) => e.group_id === groupId && e.status === "active").length;
    return { recipients_count: Math.max(count, 5) } as unknown as T;
  }

  const groupDeleteMatch = rawPath.match(/^\/api\/groups\/([^/]+)$/);
  if (groupDeleteMatch && method === "DELETE") {
    const groupId = groupDeleteMatch[1];
    db.groups = db.groups.filter((g) => g.id !== groupId);
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  // --- ENROLLMENTS ---
  if (rawPath === "/api/enrollments/me" && method === "GET") {
    const enrollments = currentUser
      ? db.enrollments.filter((e) => e.student_id === currentUser.id)
      : [];
    return { enrollments } as unknown as T;
  }

  const whatsappMatch = rawPath.match(/^\/api\/enrollments\/([^/]+)\/whatsapp-link$/);
  if (whatsappMatch && method === "GET") {
    const enr = db.enrollments.find((e) => e.id === whatsappMatch[1]);
    if (!enr) throw new ApiError("الاشتراك غير موجود", 404);
    if (enr.whatsapp_link_viewed) {
      throw new ApiError("تم عرض رابط الواتساب مسبقاً ولا يمكن عرضه مرة أخرى.", 400);
    }
    enr.whatsapp_link_viewed = true;
    const grp = db.groups.find((g) => g.id === enr.group_id);
    saveMockDb(db);
    return {
      whatsapp_link: grp?.whatsapp_link ?? "https://chat.whatsapp.com/DemoQuranGroup",
      notice: "تم فتح الرابط لمرة واحدة فقط، احفظه الآن للانضمام لمجموعة الحلقة.",
    } as unknown as T;
  }

  // --- COUPONS & PAYMENTS ---
  if (rawPath === "/api/coupons/validate" && method === "POST") {
    const code = String(body.code ?? "").trim().toUpperCase();
    const coupon = db.coupons.find((c) => c.code.toUpperCase() === code);
    const group = db.groups.find((g) => g.id === body.group_id);
    if (!coupon || !group) {
      throw new ApiError("كود الخصم غير صالح أو غير موجود.", 404);
    }
    const orig = group.price;
    const discount =
      coupon.discount_type === "free_scholarship"
        ? orig
        : Math.min(orig, coupon.value <= 100 ? Math.round((orig * coupon.value) / 100) : coupon.value);
    return {
      valid: true,
      coupon: { discount_type: coupon.discount_type },
      pricing: {
        original_amount: orig,
        discount_amount: discount,
        final_amount: Math.max(0, orig - discount),
      },
    } as unknown as T;
  }

  if (rawPath === "/api/coupons/activate-scholarship" && method === "POST") {
    const code = String(body.code ?? "").trim().toUpperCase();
    const coupon = db.coupons.find(
      (c) => c.code.toUpperCase() === code && c.discount_type === "free_scholarship",
    );
    const group = db.groups.find((g) => g.id === body.group_id);
    if (!coupon || !group || !currentUser) {
      throw new ApiError("تعذر تفعيل المنحة.", 400);
    }
    coupon.used_count += 1;
    db.enrollments.unshift({
      id: uid("enr"),
      student_id: currentUser.id,
      group_id: group.id,
      group_name: group.name,
      surah: group.surah,
      start_date: new Date().toISOString().slice(0, 10),
      end_date: null,
      status: "active",
      whatsapp_link_viewed: false,
      progress_percentage: 0,
      thumbnail_url: group.thumbnail_url,
      teacher_name: group.teacher_name,
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/payments/upload-url" && method === "POST") {
    return {
      upload_url: "static://upload/receipt",
      receipt_r2_key: `receipts/${uid("rcpt")}.${body.file_extension ?? "jpg"}`,
    } as unknown as T;
  }

  if (rawPath === "/api/payments" && method === "POST") {
    const group = db.groups.find((g) => g.id === body.group_id);
    const newPay = {
      id: uid("pay"),
      student_id: currentUser?.id ?? "stu-1",
      group_id: String(body.group_id),
      amount: group?.price ?? 200,
      coupon_id: null,
      payment_method: body.payment_method ?? "vodafone_cash",
      sender_phone: String(body.sender_phone ?? ""),
      receipt_r2_key: String(body.receipt_r2_key ?? "receipts/sample.jpg"),
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "pending" as const,
      rejection_reason: null,
      reviewed_by: null,
      created_at: new Date().toISOString(),
    };
    db.payments.unshift(newPay);
    saveMockDb(db);
    return { payment: newPay } as unknown as T;
  }

  if (rawPath === "/api/payments/me" && method === "GET") {
    const payments = currentUser
      ? db.payments.filter((p) => p.student_id === currentUser.id)
      : [];
    return { payments } as unknown as T;
  }

  if (rawPath === "/api/admin/payments" && method === "GET") {
    return { payments: db.payments } as unknown as T;
  }

  const payReviewMatch = rawPath.match(/^\/api\/admin\/payments\/([^/]+)\/review$/);
  if (payReviewMatch && method === "POST") {
    const pay = db.payments.find((p) => p.id === payReviewMatch[1]);
    if (!pay) throw new ApiError("الدفعة غير موجودة", 404);
    const approve = body.decision === "approve";
    pay.status = approve ? "approved" : "rejected";
    pay.rejection_reason = approve ? null : String(body.rejection_reason ?? "تم الرفض");
    pay.reviewed_by = currentUser?.id ?? "adm-1";
    if (approve && pay.student_id) {
      const exists = db.enrollments.some(
        (e) => e.student_id === pay.student_id && e.group_id === pay.group_id && e.status === "active",
      );
      if (!exists) {
        const grp = db.groups.find((g) => g.id === pay.group_id);
        if (grp) {
          db.enrollments.unshift({
            id: uid("enr"),
            student_id: pay.student_id,
            group_id: grp.id,
            group_name: grp.name,
            surah: grp.surah,
            start_date: new Date().toISOString().slice(0, 10),
            end_date: null,
            status: "active",
            whatsapp_link_viewed: false,
            progress_percentage: 0,
            thumbnail_url: grp.thumbnail_url,
            teacher_name: grp.teacher_name,
          });
        }
      }
    }
    addAudit(db, currentUser, approve ? "PAYMENT_APPROVED" : "PAYMENT_REJECTED", { payment_id: pay.id });
    saveMockDb(db);
    return { ok: true, payment: pay } as unknown as T;
  }

  // --- LECTURES ---
  if (rawPath === "/api/lectures" && method === "GET") {
    return { lectures: db.lectures } as unknown as T;
  }

  if (rawPath === "/api/lectures/upload-url" && method === "POST") {
    return {
      upload: {
        url: "static://upload/lecture",
        key: `lectures/${uid("lec")}.${body.file_extension ?? "mp4"}`,
        contentType: body.media_type === "pdf" ? "application/pdf" : "video/mp4",
      },
    } as unknown as T;
  }

  if (rawPath === "/api/lectures" && method === "POST") {
    const lec = {
      id: uid("lec"),
      group_id: String(body.group_id),
      title: String(body.title ?? "محاضرة جديدة"),
      video_r2_key: body.video_r2_key ?? null,
      pdf_r2_key: body.pdf_r2_key ?? null,
      has_video: Boolean(body.video_r2_key),
      has_pdf: Boolean(body.pdf_r2_key),
      scheduled_at: body.scheduled_at ?? null,
      status: body.status ?? "published",
      thumbnail_url: "/images/groups/quran-open.jpg",
    };
    db.lectures.unshift(lec);
    saveMockDb(db);
    return { lecture: lec } as unknown as T;
  }

  const lecMediaMatch = rawPath.match(/^\/api\/lectures\/([^/]+)\/media-url$/);
  if (lecMediaMatch && method === "GET") {
    const lec = db.lectures.find((l) => l.id === lecMediaMatch[1]);
    return {
      video: lec?.has_video ? { url: "#demo-video-ready", key: lec.video_r2_key ?? "" } : null,
      pdf: lec?.has_pdf ? { url: DEMO_CERT_DATA_URL, key: lec.pdf_r2_key ?? "" } : null,
    } as unknown as T;
  }

  const lecMatch = rawPath.match(/^\/api\/lectures\/([^/]+)$/);
  if (lecMatch && method === "PATCH") {
    const lec = db.lectures.find((l) => l.id === lecMatch[1]);
    if (lec && body.status) lec.status = body.status;
    saveMockDb(db);
    return { lecture: lec } as unknown as T;
  }
  if (lecMatch && method === "DELETE") {
    db.lectures = db.lectures.filter((l) => l.id !== lecMatch[1]);
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/player/launch-token" && method === "POST") {
    throw new ApiError(
      "وضع العرض الثابت (Static Demo): المشغل المحمي الخارجي غير مفعّل هنا، يمكنك استخدام زر عرض الروابط مباشرة.",
      400,
    );
  }

  // --- RECITATIONS ---
  if (rawPath === "/api/recitations" && method === "GET") {
    const list =
      currentUser?.role === "student"
        ? db.recitations.filter((r) => r.student_id === currentUser.id)
        : db.recitations;
    return { recitations: list } as unknown as T;
  }

  if (rawPath === "/api/recitations/upload-url" && method === "POST") {
    return {
      upload: {
        url: "static://upload/recitation",
        key: `recitations/${uid("rec")}.${body.file_extension ?? "m4a"}`,
      },
    } as unknown as T;
  }

  if (rawPath === "/api/recitations" && method === "POST") {
    const rec = {
      id: uid("rec"),
      student_id: currentUser?.id ?? "stu-1",
      student_name: currentUser?.name ?? "طالب",
      group_id: String(body.group_id),
      student_audio: { url: DEMO_AUDIO_DATA_URL, key: String(body.student_audio_r2_key ?? "") },
      teacher_reply_audio: null,
      teacher_reply_text: null,
      rating: null,
      created_at: new Date().toISOString(),
    };
    db.recitations.unshift(rec);
    saveMockDb(db);
    return { recitation: rec } as unknown as T;
  }

  const recReplyUploadMatch = rawPath.match(/^\/api\/recitations\/([^/]+)\/reply-upload-url$/);
  if (recReplyUploadMatch && method === "POST") {
    return {
      upload: {
        url: "static://upload/reply",
        key: `recitations/reply-${uid("r")}.${body.file_extension ?? "m4a"}`,
      },
    } as unknown as T;
  }

  const recReplyMatch = rawPath.match(/^\/api\/recitations\/([^/]+)\/reply$/);
  if (recReplyMatch && method === "PATCH") {
    const rec = db.recitations.find((r) => r.id === recReplyMatch[1]);
    if (rec) {
      if (body.teacher_reply_text) rec.teacher_reply_text = body.teacher_reply_text;
      if (body.rating) rec.rating = Number(body.rating);
      if (body.teacher_reply_audio_r2_key) {
        rec.teacher_reply_audio = { url: DEMO_AUDIO_DATA_URL, key: body.teacher_reply_audio_r2_key };
      }
      saveMockDb(db);
    }
    return { recitation: rec } as unknown as T;
  }

  // --- EXAMS & SUBMISSIONS ---
  if (rawPath === "/api/exams" && method === "GET") {
    return { exams: db.exams } as unknown as T;
  }

  if (rawPath === "/api/exams" && method === "POST") {
    const questions = Array.isArray(body.questions) ? body.questions : [];
    const totalPoints = questions.reduce((s: number, q: any) => s + Number(q.points ?? 10), 0);
    const exam = {
      id: uid("exm"),
      group_id: String(body.group_id),
      title: String(body.title ?? "اختبار جديد"),
      scheduled_at: body.scheduled_at ?? null,
      total_points: totalPoints,
      has_submitted: false,
      submission_id: null,
      questions,
    };
    db.exams.unshift(exam);
    saveMockDb(db);
    return { exam } as unknown as T;
  }

  if (rawPath === "/api/exam-submissions/audio-upload-url" && method === "POST") {
    return {
      upload: {
        url: "static://upload/exam-audio",
        key: `submissions/${uid("aud")}.${body.file_extension ?? "m4a"}`,
      },
    } as unknown as T;
  }

  if (rawPath === "/api/exam-submissions/gradebook" && method === "GET") {
    const subs = currentUser
      ? db.submissions.filter((s) => s.student_id === currentUser.id)
      : db.submissions;
    const gradebook: GradebookItem[] = subs.map((s) => {
      const ex = db.exams.find((e) => e.id === s.exam_id);
      return {
        submission_id: s.id,
        exam_id: s.exam_id,
        exam_title: s.exam_title,
        group_id: s.group_id,
        scheduled_at: ex?.scheduled_at ?? null,
        auto_score: s.auto_score,
        manual_score: s.manual_score,
        total_score: s.total_score,
        max_score: ex?.total_points ?? 30,
        teacher_notes: s.teacher_notes,
        submitted_at: s.submitted_at,
      };
    });
    return { gradebook } as unknown as T;
  }

  if (rawPath === "/api/exam-submissions" && method === "GET") {
    return { submissions: db.submissions } as unknown as T;
  }

  if (rawPath === "/api/exam-submissions" && method === "POST") {
    const ex = db.exams.find((e) => e.id === body.exam_id);
    const answers = Array.isArray(body.answers) ? body.answers : [];
    let autoScore = 0;
    if (ex) {
      for (const q of ex.questions) {
        if (q.type === "mcq") {
          const ans = answers.find((a: any) => a.questionId === q.id);
          if (ans && ans.selectedOptionIndex === q.correctOptionIndex) {
            autoScore += q.points;
          }
        }
      }
      ex.has_submitted = true;
    }
    const subId = uid("sub");
    if (ex) ex.submission_id = subId;
    db.submissions.unshift({
      id: subId,
      exam_id: String(body.exam_id),
      exam_title: ex?.title ?? "اختبار",
      group_id: ex?.group_id ?? "grp-1",
      student_id: currentUser?.id ?? "stu-1",
      student_name: currentUser?.name ?? "طالب",
      answers,
      auto_score: autoScore,
      manual_score: null,
      total_score: autoScore,
      teacher_notes: null,
      submitted_at: new Date().toISOString(),
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const gradeMatch = rawPath.match(/^\/api\/exam-submissions\/([^/]+)\/grade$/);
  if (gradeMatch && method === "PATCH") {
    const sub = db.submissions.find((s) => s.id === gradeMatch[1]);
    if (sub) {
      sub.manual_score = Number(body.manual_score ?? 0);
      sub.total_score = (sub.auto_score ?? 0) + sub.manual_score;
      sub.teacher_notes = String(body.teacher_notes ?? "");
      saveMockDb(db);
    }
    return { submission: sub } as unknown as T;
  }

  // --- ATTENDANCE ---
  if (rawPath === "/api/attendance" && method === "GET") {
    const list =
      currentUser?.role === "student"
        ? db.attendance.filter((a) => a.student_id === currentUser.id)
        : db.attendance;
    return { attendance: list } as unknown as T;
  }

  if (rawPath === "/api/attendance" && method === "POST") {
    const stu = db.users.find((u) => u.id === body.student_id);
    db.attendance.unshift({
      id: uid("att"),
      student_id: String(body.student_id),
      student_name: stu?.name ?? "طالب",
      group_id: String(body.group_id),
      date: String(body.date),
      status: body.status ?? "present",
      memorization_amount: body.memorization_amount ?? null,
      revision_amount: body.revision_amount ?? null,
      rating: body.rating ? Number(body.rating) : null,
      private_notes: body.private_notes ?? null,
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/attendance/progress" && method === "PATCH") {
    const enr = db.enrollments.find(
      (e) => e.student_id === body.student_id && e.group_id === body.group_id,
    );
    if (enr) {
      enr.progress_percentage = Number(body.progress_percentage ?? 0);
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  // --- CERTIFICATES ---
  if (rawPath === "/api/certificates" && method === "GET") {
    const list =
      currentUser?.role === "student"
        ? db.certificates.filter((c) => c.student_id === currentUser.id)
        : db.certificates;
    return { certificates: list } as unknown as T;
  }

  if (rawPath === "/api/certificates/upload-url" && method === "POST") {
    return {
      upload: {
        url: "static://upload/cert",
        key: `certificates/${uid("cert")}.pdf`,
      },
    } as unknown as T;
  }

  if (rawPath === "/api/certificates" && method === "POST") {
    const stu = db.users.find((u) => u.id === body.student_id);
    const grp = db.groups.find((g) => g.id === body.group_id);
    db.certificates.unshift({
      id: uid("cert"),
      student_id: String(body.student_id),
      student_name: stu?.name ?? "طالب",
      group_id: String(body.group_id),
      group_name: grp?.name ?? "حلقة",
      surah_or_juz: String(body.surah_or_juz ?? ""),
      issued_at: new Date().toISOString(),
      download: { url: DEMO_CERT_DATA_URL, key: String(body.pdf_r2_key ?? "") },
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  // --- TRANSFERS ---
  if (rawPath === "/api/transfers" && method === "GET") {
    const list =
      currentUser?.role === "student"
        ? db.transfers.filter((t) => t.student_id === currentUser.id)
        : db.transfers;
    return { transfers: list } as unknown as T;
  }

  if (rawPath === "/api/transfers" && method === "POST") {
    db.transfers.unshift({
      id: uid("trf"),
      student_id: currentUser?.id ?? "stu-1",
      current_group_id: String(body.current_group_id),
      target_group_id: String(body.target_group_id),
      supervisor_checked: false,
      admin_approved: false,
      status: "pending",
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const trfSupMatch = rawPath.match(/^\/api\/transfers\/([^/]+)\/supervisor-check$/);
  if (trfSupMatch && method === "POST") {
    const trf = db.transfers.find((t) => t.id === trfSupMatch[1]);
    if (trf) {
      trf.supervisor_checked = body.decision === "approve";
      if (body.decision === "reject") trf.status = "rejected";
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  const trfAdmMatch = rawPath.match(/^\/api\/transfers\/([^/]+)\/admin-decision$/);
  if (trfAdmMatch && method === "POST") {
    const trf = db.transfers.find((t) => t.id === trfAdmMatch[1]);
    if (trf) {
      const approve = body.decision === "approve";
      trf.admin_approved = approve;
      trf.status = approve ? "approved" : "rejected";
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  // --- TICKETS ---
  if (rawPath === "/api/tickets" && method === "GET") {
    const list =
      currentUser?.role === "student"
        ? db.tickets.filter((t) => t.student_id === currentUser.id)
        : db.tickets;
    return { tickets: list } as unknown as T;
  }

  if (rawPath === "/api/tickets" && method === "POST") {
    db.tickets.unshift({
      id: uid("tkt"),
      student_id: currentUser?.id ?? "stu-1",
      title: String(body.title ?? "تذكرة دعم"),
      status: "open",
      assigned_supervisor_id: null,
      created_at: new Date().toISOString(),
      messages: [
        {
          id: uid("msg"),
          senderId: currentUser?.id ?? "stu-1",
          senderRole: (currentUser?.role ?? "student") as UserRole,
          body: String(body.body ?? ""),
          createdAt: new Date().toISOString(),
        },
      ],
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const tktClaimMatch = rawPath.match(/^\/api\/tickets\/([^/]+)\/claim$/);
  if (tktClaimMatch && method === "POST") {
    const tkt = db.tickets.find((t) => t.id === tktClaimMatch[1]);
    if (tkt) {
      tkt.assigned_supervisor_id = currentUser?.id ?? "sup-1";
      tkt.status = "in_progress";
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  const tktReplyMatch = rawPath.match(/^\/api\/tickets\/([^/]+)\/reply$/);
  if (tktReplyMatch && method === "POST") {
    const tkt = db.tickets.find((t) => t.id === tktReplyMatch[1]);
    if (tkt) {
      tkt.messages.push({
        id: uid("msg"),
        senderId: currentUser?.id ?? "sup-1",
        senderRole: (currentUser?.role ?? "supervisor") as UserRole,
        body: String(body.body ?? ""),
        createdAt: new Date().toISOString(),
      });
      if (tkt.status === "open") tkt.status = "in_progress";
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  const tktCloseMatch = rawPath.match(/^\/api\/tickets\/([^/]+)\/close$/);
  if (tktCloseMatch && method === "POST") {
    const tkt = db.tickets.find((t) => t.id === tktCloseMatch[1]);
    if (tkt) {
      tkt.status = "closed";
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  // --- EVENTS ---
  if (rawPath === "/api/events" && method === "GET") {
    return { events: db.events } as unknown as T;
  }

  if (rawPath === "/api/events" && method === "POST") {
    db.events.unshift({
      id: uid("evt"),
      title: String(body.title ?? "فعالية جديدة"),
      description: body.description ?? null,
      event_date: String(body.event_date ?? new Date().toISOString()),
      created_by: currentUser?.id ?? "adm-1",
      thumbnail_url: "/images/events/seminar.jpg",
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const evtDeleteMatch = rawPath.match(/^\/api\/events\/([^/]+)$/);
  if (evtDeleteMatch && method === "DELETE") {
    db.events = db.events.filter((e) => e.id !== evtDeleteMatch[1]);
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  // --- ADMIN: USERS, TEACHERS, SUPERVISORS, FINANCE, COUPONS, SETTINGS, AUDIT ---
  if (rawPath === "/api/admin/users" && method === "GET") {
    const role = params.get("role");
    const search = (params.get("search") ?? "").trim().toLowerCase();
    let users = db.users.map(stripPassword);
    if (role) users = users.filter((u) => u.role === role);
    if (search) {
      users = users.filter(
        (u) =>
          u.name.toLowerCase().includes(search) ||
          u.email.toLowerCase().includes(search) ||
          u.phone.includes(search),
      );
    }
    return { users } as unknown as T;
  }

  const resetDevMatch = rawPath.match(/^\/api\/admin\/users\/([^/]+)\/reset-device$/);
  if (resetDevMatch && method === "POST") {
    const u = db.users.find((x) => x.id === resetDevMatch[1]);
    if (u) {
      u.device_id = null;
      u.has_device_lock = false;
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/admin/teachers" && method === "GET") {
    return { teachers: db.teachers } as unknown as T;
  }

  const teacherStatusMatch = rawPath.match(/^\/api\/admin\/teachers\/([^/]+)\/status$/);
  if (teacherStatusMatch && method === "PATCH") {
    const id = teacherStatusMatch[1];
    const t = db.teachers.find((x) => x.id === id);
    const u = db.users.find((x) => x.id === id);
    if (t && body.status) t.status = body.status;
    if (u && body.status) u.status = body.status;
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const teacherPayoutMatch = rawPath.match(/^\/api\/admin\/teachers\/([^/]+)\/payout$/);
  if (teacherPayoutMatch && method === "PATCH") {
    const t = db.teachers.find((x) => x.id === teacherPayoutMatch[1]);
    if (t?.profile) {
      t.profile.payout_type = body.payout_type;
      t.profile.payout_value = Number(body.payout_value);
      saveMockDb(db);
    }
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/admin/supervisors" && method === "GET") {
    return { supervisors: db.supervisors } as unknown as T;
  }

  if (rawPath === "/api/admin/supervisors" && method === "POST") {
    const newId = uid("sup");
    const perms: SupervisorPermissions = body.permissions ?? {
      can_manage_payments: true,
      can_manage_students: true,
      can_reset_devices: true,
      can_manage_tickets: true,
      can_manage_content: true,
    };
    const supUser: MockUserRecord = {
      id: newId,
      name: String(body.name ?? "مشرف جديد"),
      email: String(body.email),
      password: String(body.password ?? "123456"),
      phone: String(body.phone ?? ""),
      whatsapp: null,
      role: "supervisor",
      gender: body.gender === "female" ? "female" : "male",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/supervisor-1.jpg",
      supervisor_permissions: perms,
      created_at: new Date().toISOString(),
    };
    db.users.push(supUser);
    db.supervisors.push({ ...stripPassword(supUser), permissions: perms });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const supPermMatch = rawPath.match(/^\/api\/admin\/supervisors\/([^/]+)\/permissions$/);
  if (supPermMatch && method === "PUT") {
    const sup = db.supervisors.find((s) => s.id === supPermMatch[1]);
    const usr = db.users.find((u) => u.id === supPermMatch[1]);
    if (sup) sup.permissions = body as SupervisorPermissions;
    if (usr) usr.supervisor_permissions = body as SupervisorPermissions;
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const supDelMatch = rawPath.match(/^\/api\/admin\/supervisors\/([^/]+)$/);
  if (supDelMatch && method === "DELETE") {
    db.supervisors = db.supervisors.filter((s) => s.id !== supDelMatch[1]);
    db.users = db.users.filter((u) => u.id !== supDelMatch[1]);
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/admin/finance/summary" && method === "GET") {
    return computeFinanceSummary(db) as unknown as T;
  }

  if (rawPath === "/api/admin/coupons" && method === "GET") {
    return { coupons: db.coupons } as unknown as T;
  }

  if (rawPath === "/api/admin/coupons" && method === "POST") {
    db.coupons.unshift({
      id: uid("cpn"),
      code: String(body.code ?? "NEWCODE").toUpperCase(),
      discount_type: body.discount_type ?? "discount",
      value: Number(body.value ?? 20),
      max_uses: Number(body.max_uses ?? 50),
      used_count: 0,
      expires_at: body.expires_at ?? null,
    });
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  const cpnDelMatch = rawPath.match(/^\/api\/admin\/coupons\/([^/]+)$/);
  if (cpnDelMatch && method === "DELETE") {
    db.coupons = db.coupons.filter((c) => c.id !== cpnDelMatch[1]);
    saveMockDb(db);
    return { ok: true } as unknown as T;
  }

  if (rawPath === "/api/admin/settings" && method === "GET") {
    return { settings: db.settings } as unknown as T;
  }

  if (rawPath === "/api/admin/settings" && method === "PUT") {
    db.settings = { ...db.settings, ...body };
    saveMockDb(db);
    return { settings: db.settings } as unknown as T;
  }

  if (rawPath === "/api/admin/audit-logs" && method === "GET") {
    return { audit_logs: db.auditLogs } as unknown as T;
  }

  throw new ApiError(`Endpoint not implemented in static mode: ${method} ${rawPath}`, 404);
}

export const api = {
  get: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PATCH", body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PUT", body }),
  delete: <T>(path: string, options?: RequestOptions) =>
    apiRequest<T>(path, { ...options, method: "DELETE" }),
};

export async function uploadFileToPresignedUrl(
  _uploadUrl: string,
  _file: File,
  _contentType?: string,
): Promise<void> {
  // Static mode: simulate upload success
  await new Promise((r) => setTimeout(r, 120));
}

export async function downloadAuthenticatedCsv(
  path: string,
  filename: string,
): Promise<void> {
  const db = loadMockDb();
  let csv = "\uFEFF";
  if (path.includes("payments")) {
    csv += "id,student_id,group_id,amount,method,status,created_at\n";
    for (const p of db.payments) {
      csv += `${p.id},${p.student_id ?? ""},${p.group_id},${p.amount},${p.payment_method},${p.status},${p.created_at}\n`;
    }
  } else {
    csv += "id,name,email,role,status\n";
    for (const u of db.users) {
      csv += `${u.id},"${u.name}",${u.email},${u.role},${u.status}\n`;
    }
  }

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
}
