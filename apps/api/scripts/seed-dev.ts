import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiDir = path.resolve(__dirname, "..");

const PBKDF2_ITERATIONS = 100_000;
const SALT_BYTES = 16;
const HASH_BYTES = 32;

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: "SHA-256",
    },
    keyMaterial,
    HASH_BYTES * 8,
  );
  const toHex = (buf: Uint8Array) =>
    Array.from(buf)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

function sqlVal(v: string | number | boolean | null | undefined): string {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "boolean") return v ? "1" : "0";
  if (typeof v === "number") return String(v);
  return `'${v.replace(/'/g, "''")}'`;
}

function sqlJson(v: unknown): string {
  return sqlVal(JSON.stringify(v));
}

function daysAgo(days: number, hour = 10): string {
  const d = new Date(Date.now() - days * 86_400_000);
  d.setUTCHours(hour, 15, 0, 0);
  return d.toISOString();
}

function daysFromNow(days: number, hour = 18): string {
  const d = new Date(Date.now() + days * 86_400_000);
  d.setUTCHours(hour, 0, 0, 0);
  return d.toISOString();
}

function dateOnlyDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

async function main() {
  const defaultPassword = "Password123!";
  const passwordHash = await hashPassword(defaultPassword);

  const stmts: string[] = [];

  // Clear all 18 tables in reverse dependency order for idempotency
  const tablesToClear = [
    "system_settings",
    "audit_logs",
    "events",
    "group_transfer_requests",
    "support_tickets",
    "certificates",
    "attendance_and_notes",
    "recitations",
    "exam_submissions",
    "exams",
    "lectures",
    "payments",
    "coupons",
    "enrollments",
    "groups",
    "teacher_profiles",
    "supervisor_permissions",
    "users",
  ];
  for (const t of tablesToClear) {
    stmts.push(`DELETE FROM ${t};`);
  }

  // =========================================================================
  // 1. Users (1 Admin, 2 Supervisors, 5 Teachers, 15 Students = 23 users)
  // =========================================================================
  const usersData = [
    // Admin
    {
      id: "usr-admin-1",
      name: "أحمد بن عبد الله المنصور",
      email: "admin@quran.academy",
      phone: "01000000001",
      whatsapp: "01000000001",
      role: "admin",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(120),
    },
    // Supervisors
    {
      id: "usr-sup-1",
      name: "عمر بن الخطاب السالم",
      email: "supervisor1@quran.academy",
      phone: "01000000011",
      whatsapp: "01000000011",
      role: "supervisor",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(118),
    },
    {
      id: "usr-sup-2",
      name: "خديجة بنت محمد العلي",
      email: "supervisor2@quran.academy",
      phone: "01000000012",
      whatsapp: "01000000012",
      role: "supervisor",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(105),
    },
    // Teachers (3 active, 2 pending)
    {
      id: "usr-tch-1",
      name: "الشيخ محمود خليل المنشاوي",
      email: "teacher1@quran.academy",
      phone: "01011110001",
      whatsapp: "01011110001",
      role: "teacher",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(115),
    },
    {
      id: "usr-tch-2",
      name: "الأستاذة فاطمة الزهراء النجار",
      email: "teacher2@quran.academy",
      phone: "01011110002",
      whatsapp: "01011110002",
      role: "teacher",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(112),
    },
    {
      id: "usr-tch-3",
      name: "الشيخ إبراهيم الحصري",
      email: "teacher3@quran.academy",
      phone: "01011110003",
      whatsapp: "01011110003",
      role: "teacher",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(98),
    },
    {
      id: "usr-tch-4",
      name: "الشيخ ياسر عبد الباسط",
      email: "teacher4@quran.academy",
      phone: "01011110004",
      whatsapp: "01011110004",
      role: "teacher",
      gender: "male",
      ageGroup: "adult",
      status: "pending",
      deviceId: null,
      createdAt: daysAgo(4),
    },
    {
      id: "usr-tch-5",
      name: "الأستاذة مريم بنت عمران الشافعي",
      email: "teacher5@quran.academy",
      phone: "01011110005",
      whatsapp: "01011110005",
      role: "teacher",
      gender: "female",
      ageGroup: "adult",
      status: "pending",
      deviceId: null,
      createdAt: daysAgo(2),
    },
    // 15 Students (men, women, children)
    {
      id: "usr-stu-1",
      name: "عبد الرحمن طارق السيد",
      email: "student1@quran.academy",
      phone: "01122220001",
      whatsapp: "01122220001",
      role: "student",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null, // kept null so Playwright login binds cleanly
      createdAt: daysAgo(110),
    },
    {
      id: "usr-stu-2",
      name: "يوسف محمد الفاتح",
      email: "student2@quran.academy",
      phone: "01122220002",
      whatsapp: "01122220002",
      role: "student",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: "android-pixel-7-02",
      createdAt: daysAgo(102),
    },
    {
      id: "usr-stu-3",
      name: "أنس خالد الدسوقي",
      email: "student3@quran.academy",
      phone: "01122220003",
      whatsapp: "01122220003",
      role: "student",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: "iphone-15-pro-03",
      createdAt: daysAgo(95),
    },
    {
      id: "usr-stu-4",
      name: "مصطفى جمال الدين",
      email: "student4@quran.academy",
      phone: "01122220004",
      whatsapp: "01122220004",
      role: "student",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: "samsung-s23-04",
      createdAt: daysAgo(84),
    },
    {
      id: "usr-stu-5",
      name: "حسام الدين ناصر",
      email: "student5@quran.academy",
      phone: "01122220005",
      whatsapp: "01122220005",
      role: "student",
      gender: "male",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(70),
    },
    {
      id: "usr-stu-6",
      name: "عائشة أحمد الصديق",
      email: "student6@quran.academy",
      phone: "01122220006",
      whatsapp: "01122220006",
      role: "student",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: "iphone-14-06",
      createdAt: daysAgo(108),
    },
    {
      id: "usr-stu-7",
      name: "سارة محمود القاضي",
      email: "student7@quran.academy",
      phone: "01122220007",
      whatsapp: "01122220007",
      role: "student",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(90),
    },
    {
      id: "usr-stu-8",
      name: "حفصة عبد الله رشاد",
      email: "student8@quran.academy",
      phone: "01122220008",
      whatsapp: "01122220008",
      role: "student",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: "xiaomi-13-08",
      createdAt: daysAgo(75),
    },
    {
      id: "usr-stu-9",
      name: "زينب علي الحسيني",
      email: "student9@quran.academy",
      phone: "01122220009",
      whatsapp: "01122220009",
      role: "student",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(62),
    },
    {
      id: "usr-stu-10",
      name: "أسماء إبراهيم الشناوي",
      email: "student10@quran.academy",
      phone: "01122220010",
      whatsapp: "01122220010",
      role: "student",
      gender: "female",
      ageGroup: "adult",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(45),
    },
    {
      id: "usr-stu-11",
      name: "حمزة طارق السيد",
      email: "student11@quran.academy",
      phone: "01122220011",
      whatsapp: "01122220011",
      role: "student",
      gender: "male",
      ageGroup: "child",
      status: "active",
      deviceId: "ipad-air-11",
      createdAt: daysAgo(88),
    },
    {
      id: "usr-stu-12",
      name: "معاذ وليد الأنصاري",
      email: "student12@quran.academy",
      phone: "01122220012",
      whatsapp: "01122220012",
      role: "student",
      gender: "male",
      ageGroup: "child",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(65),
    },
    {
      id: "usr-stu-13",
      name: "جنى حسام المهدي",
      email: "student13@quran.academy",
      phone: "01122220013",
      whatsapp: "01122220013",
      role: "student",
      gender: "female",
      ageGroup: "child",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(50),
    },
    {
      id: "usr-stu-14",
      name: "بلال سامح النعماني",
      email: "student14@quran.academy",
      phone: "01122220014",
      whatsapp: "01122220014",
      role: "student",
      gender: "male",
      ageGroup: "child",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(30),
    },
    {
      id: "usr-stu-15",
      name: "رُقية محمد السعيد",
      email: "student15@quran.academy",
      phone: "01122220015",
      whatsapp: "01122220015",
      role: "student",
      gender: "female",
      ageGroup: "child",
      status: "active",
      deviceId: null,
      createdAt: daysAgo(15),
    },
  ];

  for (const u of usersData) {
    stmts.push(
      `INSERT INTO users (id, name, email, password_hash, phone, whatsapp, role, gender, age_group, status, device_id, fcm_token, created_at) VALUES (${sqlVal(u.id)}, ${sqlVal(u.name)}, ${sqlVal(u.email)}, ${sqlVal(passwordHash)}, ${sqlVal(u.phone)}, ${sqlVal(u.whatsapp)}, ${sqlVal(u.role)}, ${sqlVal(u.gender)}, ${sqlVal(u.ageGroup)}, ${sqlVal(u.status)}, ${sqlVal(u.deviceId)}, NULL, ${sqlVal(u.createdAt)});`,
    );
  }

  // =========================================================================
  // 2. Supervisor Permissions
  // =========================================================================
  stmts.push(
    `INSERT INTO supervisor_permissions (id, supervisor_id, can_manage_payments, can_manage_students, can_reset_devices, can_manage_tickets, can_manage_content) VALUES ('sperm-1', 'usr-sup-1', 1, 1, 1, 1, 1);`,
    `INSERT INTO supervisor_permissions (id, supervisor_id, can_manage_payments, can_manage_students, can_reset_devices, can_manage_tickets, can_manage_content) VALUES ('sperm-2', 'usr-sup-2', 1, 0, 0, 1, 0);`,
  );

  // =========================================================================
  // 3. Teacher Profiles (3 active with varied payout types, 2 pending)
  // =========================================================================
  const teacherProfilesData = [
    {
      id: "tprof-1",
      userId: "usr-tch-1",
      job: "معلم قرآن كريم وإجازات بالسند المتصل",
      memorizationDetails: "حافظ للقرآن الكريم كاملاً برواية حفص عن عاصم وشعبة",
      bio: "خبرة ١٢ عاماً في تحفيظ القرآن الكريم وتدريس أحكام التجويد للرجال والناشئة.",
      payoutType: "percentage",
      payoutValue: 50,
    },
    {
      id: "tprof-2",
      userId: "usr-tch-2",
      job: "معلمة تجويد وقراءات",
      memorizationDetails: "مجازة في القراءات العشر الصغرى من الأزهر الشريف",
      bio: "متخصصة في حلقات النساء والأطفال مع متابعة يومية لمخارج الحروف.",
      payoutType: "fixed_per_student",
      payoutValue: 120,
    },
    {
      id: "tprof-3",
      userId: "usr-tch-3",
      job: "مقرئ ومحفظ بالمسجد الجامع",
      memorizationDetails: "إجازة في رواية حفص عن عاصم ومتن الجزرية",
      bio: "أسلوب ميسر في تثبيت الحفظ والمراجعة التراكمية الأسبوعية.",
      payoutType: "fixed_per_group",
      payoutValue: 2500,
    },
    {
      id: "tprof-4",
      userId: "usr-tch-4",
      job: "إمام وخطيب ومعلم تلاوة",
      memorizationDetails: "حافظ لكتاب الله كاملاً منذ ١٠ سنوات مع إجازة حفص",
      bio: "راغب في الانضمام لتدريس حلقات الشباب والرجال.",
      payoutType: "percentage",
      payoutValue: 45,
    },
    {
      id: "tprof-5",
      userId: "usr-tch-5",
      job: "معلمة رياض أطفال وتحفيظ",
      memorizationDetails: "حافظة للقرآن كاملاً ومجازة في تحفة الأطفال",
      bio: "خبرة ٦ سنوات في تحفيظ الأطفال جزء عمّ وتبارك بطرق تفاعلية.",
      payoutType: "fixed_per_student",
      payoutValue: 100,
    },
  ];
  for (const tp of teacherProfilesData) {
    stmts.push(
      `INSERT INTO teacher_profiles (id, user_id, job, memorization_details, bio, payout_type, payout_value) VALUES (${sqlVal(tp.id)}, ${sqlVal(tp.userId)}, ${sqlVal(tp.job)}, ${sqlVal(tp.memorizationDetails)}, ${sqlVal(tp.bio)}, ${sqlVal(tp.payoutType)}, ${tp.payoutValue});`,
    );
  }

  // =========================================================================
  // 4. Groups (8 groups across men/women/children & 5 surahs)
  // =========================================================================
  const groupsData = [
    {
      id: "grp-1",
      name: "حلقة الفجر - سورة البقرة (رجال)",
      surah: "البقرة",
      teacherId: "usr-tch-1",
      category: "men",
      maxStudents: 20,
      price: 350,
      whatsappLink: "https://chat.whatsapp.com/BaqarahMenGroup01",
      status: "active",
    },
    {
      id: "grp-2",
      name: "حلقة النور - سورة يس (رجال)",
      surah: "يس",
      teacherId: "usr-tch-3",
      category: "men",
      maxStudents: 20,
      price: 250,
      whatsappLink: "https://chat.whatsapp.com/YasinMenGroup02",
      status: "active",
    },
    {
      id: "grp-3",
      name: "حلقة الجمعة - سورة الكهف (رجال)",
      surah: "الكهف",
      teacherId: "usr-tch-1",
      category: "men",
      maxStudents: 15,
      price: 200,
      whatsappLink: "https://chat.whatsapp.com/KahfMenGroup03",
      status: "active",
    },
    {
      id: "grp-4",
      name: "حلقة الريان - سورة البقرة (نساء)",
      surah: "البقرة",
      teacherId: "usr-tch-2",
      category: "women",
      maxStudents: 20,
      price: 350,
      whatsappLink: "https://chat.whatsapp.com/BaqarahWomenGroup04",
      status: "active",
    },
    {
      id: "grp-5",
      name: "حلقة الفرقان - سورة الملك (نساء)",
      surah: "الملك",
      teacherId: "usr-tch-2",
      category: "women",
      maxStudents: 18,
      price: 200,
      whatsappLink: "https://chat.whatsapp.com/MulkWomenGroup05",
      status: "active",
    },
    {
      id: "grp-6",
      name: "براعم القرآن - جزء عمّ (أطفال)",
      surah: "جزء عمّ",
      teacherId: "usr-tch-1",
      category: "children",
      maxStudents: 15,
      price: 180,
      whatsappLink: "https://chat.whatsapp.com/JuzAmmaKidsGroup06",
      status: "active",
    },
    {
      id: "grp-7",
      name: "أشبال التلاوة - سورة يس (أطفال)",
      surah: "يس",
      teacherId: "usr-tch-2",
      category: "children",
      maxStudents: 15,
      price: 180,
      whatsappLink: "https://chat.whatsapp.com/YasinKidsGroup07",
      status: "active",
    },
    {
      id: "grp-8",
      name: "حلقة الإتقان - جزء عمّ (رجال)",
      surah: "جزء عمّ",
      teacherId: "usr-tch-3",
      category: "men",
      maxStudents: 12,
      price: 300,
      whatsappLink: "https://chat.whatsapp.com/JuzAmmaMenGroup08",
      status: "active",
    },
  ];
  for (const g of groupsData) {
    stmts.push(
      `INSERT INTO groups (id, name, surah, teacher_id, category, max_students, price, whatsapp_link, status) VALUES (${sqlVal(g.id)}, ${sqlVal(g.name)}, ${sqlVal(g.surah)}, ${sqlVal(g.teacherId)}, ${sqlVal(g.category)}, ${g.maxStudents}, ${g.price}, ${sqlVal(g.whatsappLink)}, ${sqlVal(g.status)});`,
    );
  }

  // =========================================================================
  // 5. Enrollments (active 15%-95%, whatsapp_link_viewed false & true, expired, cancelled)
  // =========================================================================
  const enrollmentsData = [
    // student1 has 2 active (1 with whatsapp_link_viewed=0, 1 with 1) + 1 expired
    {
      id: "enr-1",
      studentId: "usr-stu-1",
      groupId: "grp-1",
      startDate: daysAgo(90),
      endDate: daysFromNow(30),
      status: "active",
      whatsappLinkViewed: false, // tests one-time WhatsApp link modal!
      progressPercentage: 72,
    },
    {
      id: "enr-2",
      studentId: "usr-stu-1",
      groupId: "grp-3",
      startDate: daysAgo(45),
      endDate: daysFromNow(45),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 45,
    },
    {
      id: "enr-3",
      studentId: "usr-stu-1",
      groupId: "grp-2",
      startDate: daysAgo(120),
      endDate: daysAgo(30),
      status: "expired",
      whatsappLinkViewed: true,
      progressPercentage: 100,
    },
    {
      id: "enr-4",
      studentId: "usr-stu-2",
      groupId: "grp-1",
      startDate: daysAgo(85),
      endDate: daysFromNow(35),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 85,
    },
    {
      id: "enr-5",
      studentId: "usr-stu-3",
      groupId: "grp-2",
      startDate: daysAgo(70),
      endDate: daysFromNow(20),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 64,
    },
    {
      id: "enr-6",
      studentId: "usr-stu-4",
      groupId: "grp-8",
      startDate: daysAgo(60),
      endDate: daysFromNow(30),
      status: "active",
      whatsappLinkViewed: false,
      progressPercentage: 55,
    },
    {
      id: "enr-7",
      studentId: "usr-stu-5",
      groupId: "grp-3",
      startDate: daysAgo(95),
      endDate: daysAgo(15),
      status: "cancelled",
      whatsappLinkViewed: true,
      progressPercentage: 20,
    },
    {
      id: "enr-8",
      studentId: "usr-stu-6",
      groupId: "grp-4",
      startDate: daysAgo(100),
      endDate: daysFromNow(20),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 95,
    },
    {
      id: "enr-9",
      studentId: "usr-stu-7",
      groupId: "grp-4",
      startDate: daysAgo(80),
      endDate: daysFromNow(40),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 78,
    },
    {
      id: "enr-10",
      studentId: "usr-stu-8",
      groupId: "grp-5",
      startDate: daysAgo(55),
      endDate: daysFromNow(35),
      status: "active",
      whatsappLinkViewed: false,
      progressPercentage: 52,
    },
    {
      id: "enr-11",
      studentId: "usr-stu-9",
      groupId: "grp-5",
      startDate: daysAgo(40),
      endDate: daysFromNow(50),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 38,
    },
    {
      id: "enr-12",
      studentId: "usr-stu-10",
      groupId: "grp-4",
      startDate: daysAgo(25),
      endDate: daysFromNow(65),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 18,
    },
    {
      id: "enr-13",
      studentId: "usr-stu-11",
      groupId: "grp-6",
      startDate: daysAgo(75),
      endDate: daysFromNow(15),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 88,
    },
    {
      id: "enr-14",
      studentId: "usr-stu-12",
      groupId: "grp-6",
      startDate: daysAgo(50),
      endDate: daysFromNow(40),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 60,
    },
    {
      id: "enr-15",
      studentId: "usr-stu-13",
      groupId: "grp-7",
      startDate: daysAgo(42),
      endDate: daysFromNow(48),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 47,
    },
    {
      id: "enr-16",
      studentId: "usr-stu-14",
      groupId: "grp-6",
      startDate: daysAgo(20),
      endDate: daysFromNow(70),
      status: "active",
      whatsappLinkViewed: false,
      progressPercentage: 25,
    },
    {
      id: "enr-17",
      studentId: "usr-stu-15",
      groupId: "grp-7",
      startDate: daysAgo(12),
      endDate: daysFromNow(78),
      status: "active",
      whatsappLinkViewed: true,
      progressPercentage: 15,
    },
  ];
  for (const e of enrollmentsData) {
    stmts.push(
      `INSERT INTO enrollments (id, student_id, group_id, start_date, end_date, status, whatsapp_link_viewed, progress_percentage) VALUES (${sqlVal(e.id)}, ${sqlVal(e.studentId)}, ${sqlVal(e.groupId)}, ${sqlVal(e.startDate)}, ${sqlVal(e.endDate)}, ${sqlVal(e.status)}, ${sqlVal(e.whatsappLinkViewed)}, ${e.progressPercentage});`,
    );
  }

  // =========================================================================
  // 6. Coupons (active discount, expired coupon, free scholarship)
  // =========================================================================
  const couponsData = [
    {
      id: "cpn-1",
      code: "QURAN25",
      discountType: "discount",
      value: 25,
      maxUses: 50,
      usedCount: 6,
      expiresAt: daysFromNow(90),
    },
    {
      id: "cpn-2",
      code: "RAMADAN50",
      discountType: "discount",
      value: 50,
      maxUses: 30,
      usedCount: 12,
      expiresAt: daysAgo(20),
    },
    {
      id: "cpn-3",
      code: "SCHOLAR100",
      discountType: "free_scholarship",
      value: 100,
      maxUses: 15,
      usedCount: 3,
      expiresAt: daysFromNow(120),
    },
  ];
  for (const c of couponsData) {
    stmts.push(
      `INSERT INTO coupons (id, code, discount_type, value, max_uses, used_count, expires_at) VALUES (${sqlVal(c.id)}, ${sqlVal(c.code)}, ${sqlVal(c.discountType)}, ${c.value}, ${c.maxUses}, ${c.usedCount}, ${sqlVal(c.expiresAt)});`,
    );
  }

  // =========================================================================
  // 7. Payments (22 records: pending, approved, rejected; vodafone_cash, instapay, coupons)
  // =========================================================================
  const paymentsData = [
    // Approved payments across 4 months
    { id: "pay-1", studentId: "usr-stu-1", groupId: "grp-2", amount: 250, couponId: null, method: "vodafone_cash", phone: "01012345601", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(118) },
    { id: "pay-2", studentId: "usr-stu-6", groupId: "grp-4", amount: 350, couponId: null, method: "instapay", phone: "01012345606", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(100) },
    { id: "pay-3", studentId: "usr-stu-1", groupId: "grp-1", amount: 262.5, couponId: "cpn-1", method: "instapay", phone: "01122220001", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(90) },
    { id: "pay-4", studentId: "usr-stu-2", groupId: "grp-1", amount: 350, couponId: null, method: "vodafone_cash", phone: "01122220002", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(85) },
    { id: "pay-5", studentId: "usr-stu-7", groupId: "grp-4", amount: 350, couponId: null, method: "instapay", phone: "01122220007", status: "approved", reason: null, reviewedBy: "usr-sup-2", createdAt: daysAgo(80) },
    { id: "pay-6", studentId: "usr-stu-11", groupId: "grp-6", amount: 0, couponId: "cpn-3", method: "vodafone_cash", phone: "01122220011", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(75) },
    { id: "pay-7", studentId: "usr-stu-3", groupId: "grp-2", amount: 250, couponId: null, method: "vodafone_cash", phone: "01122220003", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(70) },
    { id: "pay-8", studentId: "usr-stu-4", groupId: "grp-8", amount: 225, couponId: "cpn-1", method: "instapay", phone: "01122220004", status: "approved", reason: null, reviewedBy: "usr-sup-2", createdAt: daysAgo(60) },
    { id: "pay-9", studentId: "usr-stu-8", groupId: "grp-5", amount: 200, couponId: null, method: "vodafone_cash", phone: "01122220008", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(55) },
    { id: "pay-10", studentId: "usr-stu-12", groupId: "grp-6", amount: 180, couponId: null, method: "instapay", phone: "01122220012", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(50) },
    { id: "pay-11", studentId: "usr-stu-1", groupId: "grp-3", amount: 150, couponId: "cpn-1", method: "vodafone_cash", phone: "01122220001", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(45) },
    { id: "pay-12", studentId: "usr-stu-13", groupId: "grp-7", amount: 0, couponId: "cpn-3", method: "instapay", phone: "01122220013", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(42) },
    { id: "pay-13", studentId: "usr-stu-9", groupId: "grp-5", amount: 200, couponId: null, method: "vodafone_cash", phone: "01122220009", status: "approved", reason: null, reviewedBy: "usr-sup-2", createdAt: daysAgo(40) },
    { id: "pay-14", studentId: "usr-stu-10", groupId: "grp-4", amount: 262.5, couponId: "cpn-1", method: "instapay", phone: "01122220010", status: "approved", reason: null, reviewedBy: "usr-sup-1", createdAt: daysAgo(25) },
    { id: "pay-15", studentId: "usr-stu-14", groupId: "grp-6", amount: 180, couponId: null, method: "vodafone_cash", phone: "01122220014", status: "approved", reason: null, reviewedBy: "usr-admin-1", createdAt: daysAgo(20) },
    // Rejected payments
    { id: "pay-16", studentId: "usr-stu-5", groupId: "grp-3", amount: 200, couponId: null, method: "vodafone_cash", phone: "01122220005", status: "rejected", reason: "صورة الإيصال غير واضحة، يرجى إعادة الرفع بجودة أعلى", reviewedBy: "usr-sup-1", createdAt: daysAgo(66) },
    { id: "pay-17", studentId: "usr-stu-1", groupId: "grp-8", amount: 300, couponId: null, method: "instapay", phone: "01122220001", status: "rejected", reason: "المبلغ المحول غير مطابق لقيمة الاشتراك", reviewedBy: "usr-sup-2", createdAt: daysAgo(33) },
    { id: "pay-18", studentId: "usr-stu-2", groupId: "grp-3", amount: 200, couponId: null, method: "vodafone_cash", phone: "01122220002", status: "rejected", reason: "رقم المحول غير مطابق للبيانات المسجلة", reviewedBy: "usr-admin-1", createdAt: daysAgo(18) },
    // Pending payments (for Supervisor/Admin review queue)
    { id: "pay-19", studentId: "usr-stu-1", groupId: "grp-8", amount: 225, couponId: "cpn-1", method: "instapay", phone: "01122220001", status: "pending", reason: null, reviewedBy: null, createdAt: daysAgo(3) },
    { id: "pay-20", studentId: "usr-stu-5", groupId: "grp-1", amount: 350, couponId: null, method: "vodafone_cash", phone: "01122220005", status: "pending", reason: null, reviewedBy: null, createdAt: daysAgo(2) },
    { id: "pay-21", studentId: "usr-stu-9", groupId: "grp-4", amount: 350, couponId: null, method: "instapay", phone: "01122220009", status: "pending", reason: null, reviewedBy: null, createdAt: daysAgo(1) },
    { id: "pay-22", studentId: "usr-stu-15", groupId: "grp-6", amount: 0, couponId: "cpn-3", method: "vodafone_cash", phone: "01122220015", status: "pending", reason: null, reviewedBy: null, createdAt: daysAgo(0, 8) },
  ];
  for (const p of paymentsData) {
    stmts.push(
      `INSERT INTO payments (id, student_id, group_id, amount, coupon_id, payment_method, sender_phone, receipt_r2_key, status, rejection_reason, reviewed_by, created_at) VALUES (${sqlVal(p.id)}, ${sqlVal(p.studentId)}, ${sqlVal(p.groupId)}, ${p.amount}, ${sqlVal(p.couponId)}, ${sqlVal(p.method)}, ${sqlVal(p.phone)}, ${sqlVal(`receipts/${p.id}.jpg`)}, ${sqlVal(p.status)}, ${sqlVal(p.reason)}, ${sqlVal(p.reviewedBy)}, ${sqlVal(p.createdAt)});`,
    );
  }

  // =========================================================================
  // 8. Lectures (published with video & PDF keys + future scheduled_at)
  // =========================================================================
  const lecturesData = [
    { id: "lec-1", groupId: "grp-1", title: "الدرس الأول: أحكام الاستعاذة والبسملة ومقدمة البقرة", video: "lectures/grp-1/lec-1.mp4", pdf: "lectures/grp-1/lec-1.pdf", scheduledAt: daysAgo(85), status: "published" },
    { id: "lec-2", groupId: "grp-1", title: "الدرس الثاني: النون الساكنة والتنوين (آيات ١-٢٩)", video: "lectures/grp-1/lec-2.mp4", pdf: "lectures/grp-1/lec-2.pdf", scheduledAt: daysAgo(60), status: "published" },
    { id: "lec-3", groupId: "grp-1", title: "الدرس الثالث: المد الطبيعي والفرعي (آيات ٣٠-٧٥)", video: "lectures/grp-1/lec-3.mp4", pdf: "lectures/grp-1/lec-3.pdf", scheduledAt: daysAgo(25), status: "published" },
    { id: "lec-4", groupId: "grp-1", title: "الدرس الرابع (مجدول): مخارج الحروف وتطبيق عملي", video: null, pdf: "lectures/grp-1/lec-4.pdf", scheduledAt: daysFromNow(4), status: "published" },
    { id: "lec-5", groupId: "grp-3", title: "تدبر وتلاوة سورة الكهف - الربع الأول", video: "lectures/grp-3/lec-5.mp4", pdf: "lectures/grp-3/lec-5.pdf", scheduledAt: daysAgo(35), status: "published" },
    { id: "lec-6", groupId: "grp-3", title: "تدبر وتلاوة سورة الكهف - قصة موسى والخضر", video: null, pdf: null, scheduledAt: daysFromNow(7), status: "draft" },
    { id: "lec-7", groupId: "grp-4", title: "أحكام الميم الساكنة في سورة البقرة", video: "lectures/grp-4/lec-7.mp4", pdf: "lectures/grp-4/lec-7.pdf", scheduledAt: daysAgo(50), status: "published" },
    { id: "lec-8", groupId: "grp-6", title: "مراجعة سورة النبأ والنازعات للأطفال", video: "lectures/grp-6/lec-8.mp4", pdf: "lectures/grp-6/lec-8.pdf", scheduledAt: daysAgo(15), status: "published" },
  ];
  for (const l of lecturesData) {
    stmts.push(
      `INSERT INTO lectures (id, group_id, title, video_r2_key, pdf_r2_key, scheduled_at, status) VALUES (${sqlVal(l.id)}, ${sqlVal(l.groupId)}, ${sqlVal(l.title)}, ${sqlVal(l.video)}, ${sqlVal(l.pdf)}, ${sqlVal(l.scheduledAt)}, ${sqlVal(l.status)});`,
    );
  }

  // =========================================================================
  // 9. Exams & Submissions (MCQ + Essay + Audio; graded & pending manual)
  // =========================================================================
  const exam1Questions = [
    {
      id: "q1",
      type: "mcq",
      prompt: "ما حكم النون الساكنة عند لقائها بحرف الباء في قوله تعالى: (صُمٌّ بُكْمٌ)؟",
      options: ["إظهار حلقي", "إدغام بغنة", "إقلاب", "إخفاء حقيقي"],
      correctOptionIndex: 2,
      points: 10,
    },
    {
      id: "q2",
      type: "mcq",
      prompt: "كم عدد حروف الإظهار الحلقي؟",
      options: ["٤ حروف", "٦ حروف", "٨ حروف", "١٥ حرفاً"],
      correctOptionIndex: 1,
      points: 10,
    },
    {
      id: "q3",
      type: "essay",
      prompt: "اشرح باختصار الفرق بين المد اللازم والمد العارض للسكون مع مثال من سورة البقرة.",
      maxWords: 120,
      points: 15,
    },
    {
      id: "q4",
      type: "audio",
      prompt: "سجّل تلاوتك للآيات من ١ إلى ٥ من سورة البقرة مراعياً الغنة والمدود.",
      maxDurationSeconds: 90,
      points: 15,
    },
  ];
  const exam2Questions = [
    {
      id: "q2-1",
      type: "mcq",
      prompt: "في أي سورة وردت قصة أصحاب الكهف؟",
      options: ["سورة البقرة", "سورة الكهف", "سورة مريم", "سورة طه"],
      correctOptionIndex: 1,
      points: 10,
    },
    {
      id: "q2-2",
      type: "essay",
      prompt: "اذكر ثلاث فوائد تربوية من قصة أصحاب الكهف.",
      maxWords: 100,
      points: 10,
    },
  ];

  stmts.push(
    `INSERT INTO exams (id, group_id, title, scheduled_at, questions_json) VALUES ('exm-1', 'grp-1', 'اختبار التجويد والتلاوة الشامل - سورة البقرة', ${sqlVal(daysAgo(20))}, ${sqlJson(exam1Questions)});`,
    `INSERT INTO exams (id, group_id, title, scheduled_at, questions_json) VALUES ('exm-2', 'grp-3', 'اختبار تدبر وتلاوة سورة الكهف', ${sqlVal(daysFromNow(2))}, ${sqlJson(exam2Questions)});`,
    `INSERT INTO exams (id, group_id, title, scheduled_at, questions_json) VALUES ('exm-3', 'grp-4', 'الاختبار الشهري - سورة البقرة (نساء)', ${sqlVal(daysAgo(10))}, ${sqlJson(exam1Questions)});`,
  );

  // Submissions: student1 graded on exm-1 (so gradebook is populated, while exm-2 is open to take!), student2 pending manual grading on exm-1!
  const sub1Answers = [
    { questionId: "q1", selectedOptionIndex: 2 },
    { questionId: "q2", selectedOptionIndex: 1 },
    { questionId: "q3", essayText: "المد اللازم يمد ٦ حركات لزوماً مثل (الضالين)، أما العارض للسكون فيجوز مده ٢ أو ٤ أو ٦ حركات عند الوقف مثل (المفلحون)." },
    { questionId: "q4", audioR2Key: "exam-audio/exm-1/stu-1.webm" },
  ];
  const sub2Answers = [
    { questionId: "q1", selectedOptionIndex: 2 },
    { questionId: "q2", selectedOptionIndex: 0 },
    { questionId: "q3", essayText: "المد اللازم ٦ حركات دائماً والعارض للسكون عند الوقف فقط." },
    { questionId: "q4", audioR2Key: "exam-audio/exm-1/stu-2.webm" },
  ];

  stmts.push(
    `INSERT INTO exam_submissions (id, exam_id, student_id, answers_json, auto_score, manual_score, teacher_notes, submitted_at) VALUES ('sub-1', 'exm-1', 'usr-stu-1', ${sqlJson(sub1Answers)}, 20, 28, 'ممتاز يا عبد الرحمن، إجابتك المقالية دقيقة وتلاوتك متقنة في الغنن.', ${sqlVal(daysAgo(18))});`,
    `INSERT INTO exam_submissions (id, exam_id, student_id, answers_json, auto_score, manual_score, teacher_notes, submitted_at) VALUES ('sub-2', 'exm-1', 'usr-stu-2', ${sqlJson(sub2Answers)}, 10, NULL, NULL, ${sqlVal(daysAgo(3))});`,
    `INSERT INTO exam_submissions (id, exam_id, student_id, answers_json, auto_score, manual_score, teacher_notes, submitted_at) VALUES ('sub-3', 'exm-3', 'usr-stu-6', ${sqlJson(sub1Answers)}, 20, 29, 'أداء متميز جداً بارك الله فيك.', ${sqlVal(daysAgo(8))});`,
    `INSERT INTO exam_submissions (id, exam_id, student_id, answers_json, auto_score, manual_score, teacher_notes, submitted_at) VALUES ('sub-4', 'exm-3', 'usr-stu-7', ${sqlJson(sub2Answers)}, 10, NULL, NULL, ${sqlVal(daysAgo(2))});`,
  );

  // =========================================================================
  // 10. Recitations (pending review + reviewed with audio/text feedback & rating)
  // =========================================================================
  const recitationsData = [
    {
      id: "rec-1",
      studentId: "usr-stu-1",
      groupId: "grp-1",
      studentAudio: "recitations/grp-1/stu-1-a.webm",
      replyAudio: "recitations/grp-1/tch-1-reply-a.webm",
      replyText: "تلاوة طيبة ما شاء الله، انتبه فقط لتفخيم الراء في (الرحيم) وتطبيق القلقلة في (المفلحون).",
      rating: 5,
      createdAt: daysAgo(22),
    },
    {
      id: "rec-2",
      studentId: "usr-stu-1",
      groupId: "grp-1",
      studentAudio: "recitations/grp-1/stu-1-b.webm",
      replyAudio: null,
      replyText: null,
      rating: null,
      createdAt: daysAgo(1),
    },
    {
      id: "rec-3",
      studentId: "usr-stu-2",
      groupId: "grp-1",
      studentAudio: "recitations/grp-1/stu-2-a.webm",
      replyAudio: null,
      replyText: null,
      rating: null,
      createdAt: daysAgo(2),
    },
    {
      id: "rec-4",
      studentId: "usr-stu-6",
      groupId: "grp-4",
      studentAudio: "recitations/grp-4/stu-6-a.webm",
      replyAudio: "recitations/grp-4/tch-2-reply-a.webm",
      replyText: "أحسنتِ في تحقيق الهمزات وإتمام الحركات.",
      rating: 5,
      createdAt: daysAgo(14),
    },
    {
      id: "rec-5",
      studentId: "usr-stu-11",
      groupId: "grp-6",
      studentAudio: "recitations/grp-6/stu-11-a.webm",
      replyAudio: null,
      replyText: null,
      rating: null,
      createdAt: daysAgo(1),
    },
  ];
  for (const r of recitationsData) {
    stmts.push(
      `INSERT INTO recitations (id, student_id, group_id, student_audio_r2_key, teacher_reply_audio_r2_key, teacher_reply_text, rating, created_at) VALUES (${sqlVal(r.id)}, ${sqlVal(r.studentId)}, ${sqlVal(r.groupId)}, ${sqlVal(r.studentAudio)}, ${sqlVal(r.replyAudio)}, ${sqlVal(r.replyText)}, ${r.rating ?? "NULL"}, ${sqlVal(r.createdAt)});`,
    );
  }

  // =========================================================================
  // 11. Attendance & Private Notes (4 weeks of daily logs per active group)
  // =========================================================================
  const groupStudentsMap: Array<{ groupId: string; studentIds: string[]; memPrefix: string }> = [
    { groupId: "grp-1", studentIds: ["usr-stu-1", "usr-stu-2"], memPrefix: "البقرة" },
    { groupId: "grp-2", studentIds: ["usr-stu-3"], memPrefix: "يس" },
    { groupId: "grp-3", studentIds: ["usr-stu-1"], memPrefix: "الكهف" },
    { groupId: "grp-4", studentIds: ["usr-stu-6", "usr-stu-7", "usr-stu-10"], memPrefix: "البقرة" },
    { groupId: "grp-5", studentIds: ["usr-stu-8", "usr-stu-9"], memPrefix: "الملك" },
    { groupId: "grp-6", studentIds: ["usr-stu-11", "usr-stu-12", "usr-stu-14"], memPrefix: "جزء عمّ" },
    { groupId: "grp-7", studentIds: ["usr-stu-13", "usr-stu-15"], memPrefix: "يس" },
    { groupId: "grp-8", studentIds: ["usr-stu-4"], memPrefix: "جزء عمّ" },
  ];
  const attStatuses = ["present", "present", "present", "late", "present", "excused", "present", "absent"] as const;
  let attIdx = 0;
  // 12 session dates across 4 weeks (every ~2-3 days over past 28 days)
  const sessionDays = [27, 25, 23, 20, 18, 16, 13, 11, 9, 6, 4, 2];
  for (const gm of groupStudentsMap) {
    for (let dIdx = 0; dIdx < sessionDays.length; dIdx++) {
      const dateStr = dateOnlyDaysAgo(sessionDays[dIdx]);
      for (const sId of gm.studentIds) {
        attIdx++;
        const st = attStatuses[(attIdx + dIdx) % attStatuses.length];
        const rating = st === "absent" ? null : 4 + ((attIdx + dIdx) % 2);
        const memAmt = st === "absent" ? null : `${gm.memPrefix} - وجه ${(dIdx % 4) + 1}`;
        const revAmt = st === "absent" ? null : `مراجعة ${gm.memPrefix} (${(dIdx % 3) + 2} أوجه)`;
        const note =
          st === "present"
            ? "حفظ متقن والتزام بموعد الحلقة."
            : st === "late"
              ? "حضر متأخراً ١٠ دقائق وأتم التسميع."
              : st === "excused"
                ? "اعتذر مسبقاً لظرف عائلي."
                : "غائب دون عذر - يرجى المتابعة.";
        stmts.push(
          `INSERT INTO attendance_and_notes (id, student_id, group_id, date, status, memorization_amount, revision_amount, rating, private_notes) VALUES (${sqlVal(`att-${attIdx}`)}, ${sqlVal(sId)}, ${sqlVal(gm.groupId)}, ${sqlVal(dateStr)}, ${sqlVal(st)}, ${sqlVal(memAmt)}, ${sqlVal(revAmt)}, ${rating ?? "NULL"}, ${sqlVal(note)});`,
        );
      }
    }
  }

  // =========================================================================
  // 12. Certificates
  // =========================================================================
  stmts.push(
    `INSERT INTO certificates (id, student_id, group_id, surah_or_juz, pdf_r2_key, issued_at) VALUES ('cert-1', 'usr-stu-1', 'grp-2', 'سورة يس كاملة بالتجويد', 'certificates/cert-1.pdf', ${sqlVal(daysAgo(28))});`,
    `INSERT INTO certificates (id, student_id, group_id, surah_or_juz, pdf_r2_key, issued_at) VALUES ('cert-2', 'usr-stu-6', 'grp-4', 'نصف سورة البقرة بإتقان', 'certificates/cert-2.pdf', ${sqlVal(daysAgo(14))});`,
    `INSERT INTO certificates (id, student_id, group_id, surah_or_juz, pdf_r2_key, issued_at) VALUES ('cert-3', 'usr-stu-11', 'grp-6', 'جزء عمّ كاملاً', 'certificates/cert-3.pdf', ${sqlVal(daysAgo(7))});`,
  );

  // =========================================================================
  // 13. Support Tickets (open, in_progress claimed by supervisor, closed/resolved)
  // =========================================================================
  const tkt1Messages = [
    { id: "m1", senderId: "usr-stu-1", senderRole: "student", body: "السلام عليكم، أرجو مساعدتي في معرفة موعد اختبار سورة الكهف القادم.", createdAt: daysAgo(5) },
    { id: "m2", senderId: "usr-sup-1", senderRole: "supervisor", body: "وعليكم السلام ورحمة الله، تم استلام استفسارك. موعد الاختبار مجدول بعد يومين الساعة ٦ مساءً بتوقيت القاهرة.", createdAt: daysAgo(4) },
  ];
  const tkt2Messages = [
    { id: "m3", senderId: "usr-stu-1", senderRole: "student", body: "تم تفعيل اشتراكي في حلقة البقرة ولكن أحتاج توضيحاً حول رفع التلاوة الصوتية.", createdAt: daysAgo(30) },
    { id: "m4", senderId: "usr-sup-2", senderRole: "supervisor", body: "أهلاً بك، يمكنك رفع التلاوة من تبويب (التلاوات الصوتية) بصيغة MP3 أو WebM بحد أقصى ٥ دقائق.", createdAt: daysAgo(29) },
    { id: "m5", senderId: "usr-stu-1", senderRole: "student", body: "جزاكم الله خيراً، تم الرفع بنجاح.", createdAt: daysAgo(28) },
  ];
  const tkt3Messages = [
    { id: "m6", senderId: "usr-stu-6", senderRole: "student", body: "قمت بتغيير هاتفي وأحتاج إلى فك ربط الجهاز القديم للدخول من الهاتف الجديد.", createdAt: daysAgo(1) },
  ];

  stmts.push(
    `INSERT INTO support_tickets (id, student_id, title, status, assigned_supervisor_id, messages_json, created_at) VALUES ('tkt-1', 'usr-stu-1', 'استفسار عن موعد اختبار سورة الكهف', 'in_progress', 'usr-sup-1', ${sqlJson(tkt1Messages)}, ${sqlVal(daysAgo(5))});`,
    `INSERT INTO support_tickets (id, student_id, title, status, assigned_supervisor_id, messages_json, created_at) VALUES ('tkt-2', 'usr-stu-1', 'طريقة رفع التلاوة الصوتية', 'closed', 'usr-sup-2', ${sqlJson(tkt2Messages)}, ${sqlVal(daysAgo(30))});`,
    `INSERT INTO support_tickets (id, student_id, title, status, assigned_supervisor_id, messages_json, created_at) VALUES ('tkt-3', 'usr-stu-6', 'طلب فك ربط الجهاز القديم', 'open', NULL, ${sqlJson(tkt3Messages)}, ${sqlVal(daysAgo(1))});`,
  );

  // =========================================================================
  // 14. Group Transfer Requests (new, supervisor-checked, admin-approved)
  // =========================================================================
  stmts.push(
    `INSERT INTO group_transfer_requests (id, student_id, current_group_id, target_group_id, supervisor_checked, admin_approved, status) VALUES ('trf-1', 'usr-stu-1', 'grp-3', 'grp-8', 0, 0, 'pending');`,
    `INSERT INTO group_transfer_requests (id, student_id, current_group_id, target_group_id, supervisor_checked, admin_approved, status) VALUES ('trf-2', 'usr-stu-2', 'grp-1', 'grp-2', 1, 0, 'pending');`,
    `INSERT INTO group_transfer_requests (id, student_id, current_group_id, target_group_id, supervisor_checked, admin_approved, status) VALUES ('trf-3', 'usr-stu-7', 'grp-5', 'grp-4', 1, 1, 'approved');`,
  );

  // =========================================================================
  // 15. Events / Competitions
  // =========================================================================
  const eventsData = [
    {
      id: "evt-1",
      title: "المسابقة القرآنية الكبرى لحفظ سورة البقرة",
      description: "مسابقة فصلية لطلاب وطالبات حلقات البقرة مع جوائز وشهادات تقدير ومِنح مجانية للمراكز الثلاثة الأولى.",
      eventDate: daysFromNow(14),
      createdBy: "usr-admin-1",
    },
    {
      id: "evt-2",
      title: "ملتقى التجويد التطبيقي وتصحيح التلاوة",
      description: "ورشة تفاعلية مباشرة مع مشايخ الإقراء حول مخارج الحروف والمدود.",
      eventDate: daysFromNow(6),
      createdBy: "usr-sup-1",
    },
    {
      id: "evt-3",
      title: "حفل تكريم حفظة جزء عمّ للأشبال والبراعم",
      description: "احتفالية تكريم الأطفال المتميزين في حلقات جزء عمّ وسورة يس.",
      eventDate: daysAgo(12),
      createdBy: "usr-admin-1",
    },
  ];
  for (const ev of eventsData) {
    stmts.push(
      `INSERT INTO events (id, title, description, event_date, created_by) VALUES (${sqlVal(ev.id)}, ${sqlVal(ev.title)}, ${sqlVal(ev.description)}, ${sqlVal(ev.eventDate)}, ${sqlVal(ev.createdBy)});`,
    );
  }

  // =========================================================================
  // 16. Audit Logs (28 historical actions across 4 months)
  // =========================================================================
  const auditActions = [
    { userId: "usr-admin-1", action: "ADMIN_INIT_PLATFORM", details: { note: "تهيئة إعدادات المنصة الأساسية" }, days: 120 },
    { userId: "usr-admin-1", action: "TEACHER_APPROVED", details: { teacherId: "usr-tch-1", payoutType: "percentage", payoutValue: 50 }, days: 115 },
    { userId: "usr-admin-1", action: "TEACHER_APPROVED", details: { teacherId: "usr-tch-2", payoutType: "fixed_per_student", payoutValue: 120 }, days: 112 },
    { userId: "usr-admin-1", action: "SUPERVISOR_CREATED", details: { supervisorId: "usr-sup-1" }, days: 110 },
    { userId: "usr-admin-1", action: "COUPON_CREATED", details: { code: "RAMADAN50", discountType: "discount", value: 50 }, days: 105 },
    { userId: "usr-sup-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-2", studentId: "usr-stu-6" }, days: 100 },
    { userId: "usr-admin-1", action: "TEACHER_APPROVED", details: { teacherId: "usr-tch-3", payoutType: "fixed_per_group", payoutValue: 2500 }, days: 98 },
    { userId: "usr-admin-1", action: "COUPON_CREATED", details: { code: "QURAN25", discountType: "discount", value: 25 }, days: 95 },
    { userId: "usr-admin-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-3", studentId: "usr-stu-1" }, days: 90 },
    { userId: "usr-sup-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-4", studentId: "usr-stu-2" }, days: 85 },
    { userId: "usr-sup-2", action: "PAYMENT_APPROVED", details: { paymentId: "pay-5", studentId: "usr-stu-7" }, days: 80 },
    { userId: "usr-admin-1", action: "COUPON_CREATED", details: { code: "SCHOLAR100", discountType: "free_scholarship", value: 100 }, days: 78 },
    { userId: "usr-admin-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-6", studentId: "usr-stu-11" }, days: 75 },
    { userId: "usr-sup-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-7", studentId: "usr-stu-3" }, days: 70 },
    { userId: "usr-sup-1", action: "PAYMENT_REJECTED", details: { paymentId: "pay-16", reason: "صورة الإيصال غير واضحة" }, days: 66 },
    { userId: "usr-sup-2", action: "PAYMENT_APPROVED", details: { paymentId: "pay-8", studentId: "usr-stu-4" }, days: 60 },
    { userId: "usr-sup-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-9", studentId: "usr-stu-8" }, days: 55 },
    { userId: "usr-admin-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-10", studentId: "usr-stu-12" }, days: 50 },
    { userId: "usr-sup-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-11", studentId: "usr-stu-1" }, days: 45 },
    { userId: "usr-admin-1", action: "PAYMENT_APPROVED", details: { paymentId: "pay-12", studentId: "usr-stu-13" }, days: 42 },
    { userId: "usr-sup-2", action: "TICKET_RESOLVED", details: { ticketId: "tkt-2" }, days: 28 },
    { userId: "usr-sup-1", action: "TRANSFER_CHECKED", details: { transferId: "trf-3" }, days: 25 },
    { userId: "usr-admin-1", action: "TRANSFER_APPROVED", details: { transferId: "trf-3" }, days: 24 },
    { userId: "usr-admin-1", action: "PAYMENT_REJECTED", details: { paymentId: "pay-18", reason: "رقم المحول غير مطابق" }, days: 18 },
    { userId: "usr-admin-1", action: "EVENT_CREATED", details: { eventId: "evt-3" }, days: 15 },
    { userId: "usr-sup-1", action: "DEVICE_RESET", details: { studentId: "usr-stu-5" }, days: 10 },
    { userId: "usr-sup-1", action: "TICKET_CLAIMED", details: { ticketId: "tkt-1" }, days: 4 },
    { userId: "usr-admin-1", action: "SETTINGS_UPDATED", details: { audio_retention_days: 90 }, days: 2 },
  ];
  auditActions.forEach((a, i) => {
    stmts.push(
      `INSERT INTO audit_logs (id, user_id, action, details_json, created_at) VALUES (${sqlVal(`aud-${i + 1}`)}, ${sqlVal(a.userId)}, ${sqlVal(a.action)}, ${sqlJson(a.details)}, ${sqlVal(daysAgo(a.days))});`,
    );
  });

  // =========================================================================
  // 17. System Settings
  // =========================================================================
  const rejectionReasons = [
    "صورة الإيصال غير واضحة",
    "المبلغ المحول غير مطابق لقيمة الاشتراك",
    "رقم المحول غير مطابق للبيانات المسجلة",
    "إيصال مكرر أو مستخدم مسبقاً",
  ];
  const cannedResponses = [
    {
      id: "cr-1",
      title: "طريقة رفع التلاوة",
      body: "أهلاً بك، يمكنك رفع تلاوتك الصوتية من تبويب (التلاوات الصوتية) داخل حسابك وسيتم مراجعتها من المعلم خلال ٢٤ ساعة.",
    },
    {
      id: "cr-2",
      title: "تأكيد مراجعة الدفع",
      body: "شكراً لتواصلك معنا، طلب الدفع الخاص بك قيد المراجعة وسيتم تفعيل اشتراكك فور التحقق من الإيصال.",
    },
    {
      id: "cr-3",
      title: "فك ربط الجهاز",
      body: "تم فك ربط جهازك السابق بنجاح، يمكنك الآن تسجيل الدخول من جهازك الجديد.",
    },
  ];
  stmts.push(
    `INSERT INTO system_settings (key, value) VALUES ('audio_retention_days', '90');`,
    `INSERT INTO system_settings (key, value) VALUES ('predefined_rejection_reasons', ${sqlJson(rejectionReasons)});`,
    `INSERT INTO system_settings (key, value) VALUES ('canned_responses', ${sqlJson(cannedResponses)});`,
  );

  const tmpSqlPath = path.join(apiDir, ".seed-dev.tmp.sql");
  fs.writeFileSync(tmpSqlPath, stmts.join("\n"), "utf8");

  try {
    const cmd = process.platform === "win32" ? "npx.cmd" : "npx";
    execFileSync(
      cmd,
      [
        "wrangler",
        "d1",
        "execute",
        "quran-platform-db",
        "--local",
        "--file",
        ".seed-dev.tmp.sql",
      ],
      {
        cwd: apiDir,
        stdio: "inherit",
        shell: process.platform === "win32",
      },
    );
    console.log("Seeded all 18 tables in local D1 successfully.");
    console.log("Credentials (Password for all accounts: Password123!):");
    console.log("  Admin:      admin@quran.academy");
    console.log("  Supervisor: supervisor1@quran.academy (full perms) | supervisor2@quran.academy");
    console.log("  Teacher:    teacher1@quran.academy | teacher2@quran.academy | teacher3@quran.academy");
    console.log("  Student:    student1@quran.academy (and student2..student15@quran.academy)");
  } finally {
    if (fs.existsSync(tmpSqlPath)) {
      fs.unlinkSync(tmpSqlPath);
    }
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
