import type {
  AttendanceItem,
  AuditLogItem,
  AuthUser,
  CertificateItem,
  CouponItem,
  EnrollmentItem,
  EventItem,
  ExamItem,
  ExamSubmissionItem,
  FinanceSummary,
  GroupItem,
  LectureItem,
  PaymentItem,
  RecitationItem,
  SupervisorAdminItem,
  SystemSettings,
  TeacherAdminItem,
  TicketItem,
  TransferItem,
} from "@/types/api";

export interface MockUserRecord extends AuthUser {
  password: string;
}

export interface MockDatabase {
  users: MockUserRecord[];
  teachers: TeacherAdminItem[];
  supervisors: SupervisorAdminItem[];
  groups: GroupItem[];
  enrollments: Array<EnrollmentItem & { student_id: string }>;
  payments: PaymentItem[];
  lectures: LectureItem[];
  recitations: RecitationItem[];
  exams: ExamItem[];
  submissions: ExamSubmissionItem[];
  attendance: AttendanceItem[];
  certificates: CertificateItem[];
  transfers: TransferItem[];
  tickets: TicketItem[];
  events: EventItem[];
  coupons: CouponItem[];
  settings: SystemSettings;
  auditLogs: AuditLogItem[];
}

const DB_STORAGE_KEY = "quran_academy_static_db_v2";

// Tiny valid WAV silent/tone data URI for playable audio previews in static mode
export const DEMO_AUDIO_DATA_URL =
  "data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA";

// Printable/downloadable SVG certificate preview data URL
export const DEMO_CERT_DATA_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="620" viewBox="0 0 900 620">
  <rect width="900" height="620" fill="#FDFBF7"/>
  <rect x="24" y="24" width="852" height="572" fill="none" stroke="#065F46" stroke-width="6" rx="16"/>
  <rect x="38" y="38" width="824" height="544" fill="none" stroke="#D97706" stroke-width="2" rx="12"/>
  <text x="450" y="120" text-anchor="middle" font-family="Arial, sans-serif" font-size="34" font-weight="bold" fill="#065F46">أكاديمية النور لتحفيظ القرآن الكريم</text>
  <text x="450" y="175" text-anchor="middle" font-family="Arial, sans-serif" font-size="26" fill="#B45309">شهادة إتمام وإتقان</text>
  <text x="450" y="270" text-anchor="middle" font-family="Arial, sans-serif" font-size="22" fill="#1E293B">تشهد إدارة الأكاديمية بإتمام الطالب حفظ ومراجعة المقرر بنجاح وتقدير ممتاز</text>
  <text x="450" y="350" text-anchor="middle" font-family="Arial, sans-serif" font-size="28" font-weight="bold" fill="#064E3B">بارك الله فيكم ونفع بكم</text>
  <text x="450" y="490" text-anchor="middle" font-family="Arial, sans-serif" font-size="16" fill="#64748B">شهادة إلكترونية موثقة — النسخة الاستعراضية</text>
</svg>`);

function createInitialDb(): MockDatabase {
  const users: MockUserRecord[] = [
    {
      id: "stu-1",
      name: "عمر بن الخطاب المصري",
      email: "student@academy.com",
      password: "Demo@2026",
      phone: "01012345678",
      whatsapp: "201012345678",
      role: "student",
      gender: "male",
      age_group: "adult",
      status: "active",
      device_id: "web-demo-student-1",
      has_device_lock: true,
      avatar_url: "/images/avatars/student-1.jpg",
      created_at: "2026-09-01T09:00:00.000Z",
    },
    {
      id: "stu-2",
      name: "سارة أحمد محمود",
      email: "student2@quran-academy.com",
      password: "123456",
      phone: "01098765432",
      whatsapp: "201098765432",
      role: "student",
      gender: "female",
      age_group: "adult",
      status: "active",
      device_id: "web-demo-student-2",
      has_device_lock: true,
      avatar_url: "/images/avatars/student-2.jpg",
      created_at: "2026-09-05T10:30:00.000Z",
    },
    {
      id: "stu-3",
      name: "حمزة عبد الله السعيد",
      email: "student3@quran-academy.com",
      password: "123456",
      phone: "01122334455",
      whatsapp: "201122334455",
      role: "student",
      gender: "male",
      age_group: "child",
      status: "active",
      has_device_lock: false,
      avatar_url: "/images/avatars/student-1.jpg",
      created_at: "2026-09-10T11:00:00.000Z",
    },
    {
      id: "stu-4",
      name: "ياسين محمد طارق",
      email: "yassin@quran-academy.com",
      password: "123456",
      phone: "01233445566",
      whatsapp: "201233445566",
      role: "student",
      gender: "male",
      age_group: "adult",
      status: "active",
      has_device_lock: true,
      avatar_url: "/images/avatars/student-1.jpg",
      created_at: "2026-09-15T14:20:00.000Z",
    },
    {
      id: "stu-5",
      name: "مريم خالد إبراهيم",
      email: "mariam@quran-academy.com",
      password: "123456",
      phone: "01555667788",
      whatsapp: "201555667788",
      role: "student",
      gender: "female",
      age_group: "adult",
      status: "active",
      has_device_lock: true,
      avatar_url: "/images/avatars/student-2.jpg",
      created_at: "2026-10-01T08:15:00.000Z",
    },
    {
      id: "tch-1",
      name: "الشيخ محمد العريفي",
      email: "teacher@academy.com",
      password: "Demo@2026",
      phone: "01001122334",
      whatsapp: "201001122334",
      role: "teacher",
      gender: "male",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/teacher-1.jpg",
      created_at: "2026-08-01T08:00:00.000Z",
    },
    {
      id: "tch-2",
      name: "الشيخ أحمد بن علي",
      email: "teacher2@quran-academy.com",
      password: "123456",
      phone: "01002233445",
      whatsapp: "201002233445",
      role: "teacher",
      gender: "male",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/teacher-2.jpg",
      created_at: "2026-08-03T08:00:00.000Z",
    },
    {
      id: "tch-3",
      name: "المعلمة فاطمة الزهراء",
      email: "teacher3@quran-academy.com",
      password: "123456",
      phone: "01003344556",
      whatsapp: "201003344556",
      role: "teacher",
      gender: "female",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/teacher-3.jpg",
      created_at: "2026-08-05T08:00:00.000Z",
    },
    {
      id: "tch-4",
      name: "الشيخ يوسف النجار",
      email: "teacher4@quran-academy.com",
      password: "123456",
      phone: "01004455667",
      whatsapp: "201004455667",
      role: "teacher",
      gender: "male",
      age_group: "adult",
      status: "pending",
      avatar_url: "/images/avatars/teacher-1.jpg",
      created_at: "2026-12-10T12:00:00.000Z",
    },
    {
      id: "sup-1",
      name: "أ. خالد المنصور",
      email: "supervisor@academy.com",
      password: "Demo@2026",
      phone: "01111222333",
      whatsapp: "201111222333",
      role: "supervisor",
      gender: "male",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/supervisor-1.jpg",
      supervisor_permissions: {
        can_manage_payments: true,
        can_manage_students: true,
        can_reset_devices: true,
        can_manage_tickets: true,
        can_manage_content: true,
      },
      created_at: "2026-08-01T08:00:00.000Z",
    },
    {
      id: "adm-1",
      name: "د. عبد الرحمن السديس",
      email: "admin@academy.com",
      password: "Demo@2026",
      phone: "01000000001",
      whatsapp: "201000000001",
      role: "admin",
      gender: "male",
      age_group: "adult",
      status: "active",
      avatar_url: "/images/avatars/admin-1.jpg",
      created_at: "2026-07-15T08:00:00.000Z",
    },
  ];

  const teachers: TeacherAdminItem[] = [
    {
      ...users[5],
      profile: {
        id: "tp-1",
        job: "إمام وخطيب ومقرئ بالقراءات العشر",
        memorization_details: "حافظ للقرآن الكريم كاملاً بإجازة متصلة السند (عاصم وابن كثير)",
        bio: "خبرة 14 عاماً في تحفيظ الكبار وتأهيل المجازين عبر المنصات الرقمية.",
        payout_type: "percentage",
        payout_value: 70,
      },
    },
    {
      ...users[6],
      profile: {
        id: "tp-2",
        job: "معلم تجويد وقراءات",
        memorization_details: "مجاز برواية حفص وشعبة عن عاصم مع إجازة في الجزرية",
        bio: "متخصص في تصحيح التلاوة وضبط مخارج الحروف وتدريس التفسير الميسر.",
        payout_type: "fixed_per_student",
        payout_value: 140,
      },
    },
    {
      ...users[7],
      profile: {
        id: "tp-3",
        job: "معلمة قرآن كريم للقسم النسائي",
        memorization_details: "مجازة بالقراءات السبع من معهد القراءات بالأزهر",
        bio: "إشراف على حلقات النساء وتأهيل المعلمات الجدد مع متابعة يومية دقيقة.",
        payout_type: "percentage",
        payout_value: 75,
      },
    },
    {
      ...users[8],
      profile: {
        id: "tp-4",
        job: "معلم القاعدة النورانية والأشبال",
        memorization_details: "حافظ لكتاب الله كاملاً ومتخصص في تربية النشء",
        bio: "أسلوب تفاعلي محبب للأطفال في الحفظ والتكرار.",
        payout_type: "fixed_per_group",
        payout_value: 1800,
      },
    },
  ];

  const supervisors: SupervisorAdminItem[] = [
    {
      ...users[9],
      permissions: users[9].supervisor_permissions!,
    },
  ];

  const groups: GroupItem[] = [
    {
      id: "grp-1",
      name: "حلقة إتقان سورة البقرة (المستوى المتقدم)",
      surah: "البقرة",
      teacher_id: "tch-1",
      teacher_name: "الشيخ محمد العريفي",
      category: "men",
      max_students: 25,
      enrolled_count: 19,
      available_spots: 6,
      price: 250,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoBaqarahGroup",
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
    },
    {
      id: "grp-2",
      name: "حلقة حفظ سورة آل عمران بالتفسير الميسر",
      surah: "آل عمران",
      teacher_id: "tch-1",
      teacher_name: "الشيخ محمد العريفي",
      category: "men",
      max_students: 20,
      enrolled_count: 14,
      available_spots: 6,
      price: 220,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoImranGroup",
      thumbnail_url: "/images/groups/quran-open.jpg",
    },
    {
      id: "grp-3",
      name: "حلقة تثبيت سورة النساء والمائدة",
      surah: "النساء",
      teacher_id: "tch-2",
      teacher_name: "الشيخ أحمد بن علي",
      category: "men",
      max_students: 20,
      enrolled_count: 16,
      available_spots: 4,
      price: 240,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoNisaGroup",
      thumbnail_url: "/images/groups/mosque-arch.jpg",
    },
    {
      id: "grp-4",
      name: "حلقة سورة يس والواقعة والملك",
      surah: "يس",
      teacher_id: "tch-2",
      teacher_name: "الشيخ أحمد بن علي",
      category: "men",
      max_students: 30,
      enrolled_count: 22,
      available_spots: 8,
      price: 180,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoYasinGroup",
      thumbnail_url: "/images/groups/islamic-lamp.jpg",
    },
    {
      id: "grp-5",
      name: "حلقة تلاوة وتجويد سورة الكهف",
      surah: "الكهف",
      teacher_id: "tch-1",
      teacher_name: "الشيخ محمد العريفي",
      category: "men",
      max_students: 25,
      enrolled_count: 15,
      available_spots: 10,
      price: 190,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoKahfGroup",
      thumbnail_url: "/images/groups/mosque-interior.jpg",
    },
    {
      id: "grp-6",
      name: "حلقة الإجازة بالسند المتصل (رواية حفص)",
      surah: "البقرة",
      teacher_id: "tch-1",
      teacher_name: "الشيخ محمد العريفي",
      category: "men",
      max_students: 10,
      enrolled_count: 8,
      available_spots: 2,
      price: 450,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoIjazahGroup",
      thumbnail_url: "/images/groups/calligraphy.jpg",
    },
    {
      id: "grp-7",
      name: "حلقة النور للنساء: حفظ سورة البقرة",
      surah: "البقرة",
      teacher_id: "tch-3",
      teacher_name: "المعلمة فاطمة الزهراء",
      category: "women",
      max_students: 25,
      enrolled_count: 21,
      available_spots: 4,
      price: 230,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoWomenBaqarah",
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
    },
    {
      id: "grp-8",
      name: "حلقة أمهات المؤمنين: سورة النور والأحزاب",
      surah: "النور",
      teacher_id: "tch-3",
      teacher_name: "المعلمة فاطمة الزهراء",
      category: "women",
      max_students: 22,
      enrolled_count: 17,
      available_spots: 5,
      price: 200,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoWomenNoor",
      thumbnail_url: "/images/groups/study-desk.jpg",
    },
    {
      id: "grp-9",
      name: "حلقة تبيان للنساء: مراجعة جزء عمّ وتبارك",
      surah: "النبأ",
      teacher_id: "tch-3",
      teacher_name: "المعلمة فاطمة الزهراء",
      category: "women",
      max_students: 30,
      enrolled_count: 24,
      available_spots: 6,
      price: 170,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoWomenAmma",
      thumbnail_url: "/images/groups/quran-open.jpg",
    },
    {
      id: "grp-10",
      name: "حلقة براعم الإيمان: جزء عمّ بالتلقين",
      surah: "النبأ",
      teacher_id: "tch-2",
      teacher_name: "الشيخ أحمد بن علي",
      category: "children",
      max_students: 18,
      enrolled_count: 15,
      available_spots: 3,
      price: 150,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoKidsAmma",
      thumbnail_url: "/images/groups/kids-learning.jpg",
    },
    {
      id: "grp-11",
      name: "حلقة أشبال القرآن: جزء تبارك",
      surah: "الملك",
      teacher_id: "tch-2",
      teacher_name: "الشيخ أحمد بن علي",
      category: "children",
      max_students: 18,
      enrolled_count: 12,
      available_spots: 6,
      price: 160,
      status: "active",
      whatsapp_link: "https://chat.whatsapp.com/DemoKidsTabarak",
      thumbnail_url: "/images/groups/kids-learning.jpg",
    },
    {
      id: "grp-12",
      name: "حلقة القاعدة النورانية وتصحيح المخارج",
      surah: "الفاتحة",
      teacher_id: "tch-3",
      teacher_name: "المعلمة فاطمة الزهراء",
      category: "children",
      max_students: 20,
      enrolled_count: 20,
      available_spots: 0,
      price: 140,
      status: "full",
      whatsapp_link: "https://chat.whatsapp.com/DemoKidsNoorania",
      thumbnail_url: "/images/groups/study-desk.jpg",
    },
  ];

  const enrollments: Array<EnrollmentItem & { student_id: string }> = [
    {
      id: "enr-1",
      student_id: "stu-1",
      group_id: "grp-1",
      group_name: "حلقة إتقان سورة البقرة (المستوى المتقدم)",
      surah: "البقرة",
      start_date: "2026-09-10",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: false,
      progress_percentage: 78,
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
      teacher_name: "الشيخ محمد العريفي",
    },
    {
      id: "enr-2",
      student_id: "stu-1",
      group_id: "grp-2",
      group_name: "حلقة حفظ سورة آل عمران بالتفسير الميسر",
      surah: "آل عمران",
      start_date: "2026-10-01",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: true,
      progress_percentage: 54,
      thumbnail_url: "/images/groups/quran-open.jpg",
      teacher_name: "الشيخ محمد العريفي",
    },
    {
      id: "enr-3",
      student_id: "stu-1",
      group_id: "grp-5",
      group_name: "حلقة تلاوة وتجويد سورة الكهف",
      surah: "الكهف",
      start_date: "2026-11-01",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: false,
      progress_percentage: 92,
      thumbnail_url: "/images/groups/mosque-interior.jpg",
      teacher_name: "الشيخ محمد العريفي",
    },
    {
      id: "enr-4",
      student_id: "stu-2",
      group_id: "grp-7",
      group_name: "حلقة النور للنساء: حفظ سورة البقرة",
      surah: "البقرة",
      start_date: "2026-09-12",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: true,
      progress_percentage: 66,
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
      teacher_name: "المعلمة فاطمة الزهراء",
    },
    {
      id: "enr-5",
      student_id: "stu-3",
      group_id: "grp-10",
      group_name: "حلقة براعم الإيمان: جزء عمّ بالتلقين",
      surah: "النبأ",
      start_date: "2026-10-05",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: false,
      progress_percentage: 85,
      thumbnail_url: "/images/groups/kids-learning.jpg",
      teacher_name: "الشيخ أحمد بن علي",
    },
    {
      id: "enr-6",
      student_id: "stu-4",
      group_id: "grp-1",
      group_name: "حلقة إتقان سورة البقرة (المستوى المتقدم)",
      surah: "البقرة",
      start_date: "2026-09-15",
      end_date: null,
      status: "active",
      whatsapp_link_viewed: true,
      progress_percentage: 62,
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
      teacher_name: "الشيخ محمد العريفي",
    },
  ];

  const lectures: LectureItem[] = [
    {
      id: "lec-1",
      group_id: "grp-1",
      title: "الدرس الأول: أحكام النون الساكنة والتنوين وتطبيقها في الربع الأول من البقرة",
      video_r2_key: "lectures/grp-1/lec-1.mp4",
      pdf_r2_key: "lectures/grp-1/lec-1.pdf",
      has_video: true,
      has_pdf: true,
      scheduled_at: "2026-12-10T18:00:00.000Z",
      status: "published",
      thumbnail_url: "/images/groups/mushaf-gold.jpg",
    },
    {
      id: "lec-2",
      group_id: "grp-1",
      title: "الدرس الثاني: المدود الفرعية وأسبابها (الآيات 40 - 75)",
      video_r2_key: "lectures/grp-1/lec-2.mp4",
      pdf_r2_key: "lectures/grp-1/lec-2.pdf",
      has_video: true,
      has_pdf: true,
      scheduled_at: "2026-12-14T18:00:00.000Z",
      status: "published",
      thumbnail_url: "/images/groups/quran-open.jpg",
    },
    {
      id: "lec-3",
      group_id: "grp-1",
      title: "الدرس الثالث: الوقف والابتداء في قصص بني إسرائيل",
      video_r2_key: "lectures/grp-1/lec-3.mp4",
      pdf_r2_key: null,
      has_video: true,
      has_pdf: false,
      scheduled_at: "2026-12-17T18:00:00.000Z",
      status: "published",
      thumbnail_url: "/images/groups/mosque-arch.jpg",
    },
    {
      id: "lec-4",
      group_id: "grp-2",
      title: "مقدمة سورة آل عمران ومحاورها التربوية",
      video_r2_key: "lectures/grp-2/lec-1.mp4",
      pdf_r2_key: "lectures/grp-2/lec-1.pdf",
      has_video: true,
      has_pdf: true,
      scheduled_at: "2026-12-12T19:00:00.000Z",
      status: "published",
      thumbnail_url: "/images/groups/islamic-lamp.jpg",
    },
    {
      id: "lec-5",
      group_id: "grp-5",
      title: "أحكام السكت والإدغام في سورة الكهف",
      video_r2_key: "lectures/grp-5/lec-1.mp4",
      pdf_r2_key: "lectures/grp-5/lec-1.pdf",
      has_video: true,
      has_pdf: true,
      scheduled_at: "2026-12-15T20:00:00.000Z",
      status: "published",
      thumbnail_url: "/images/groups/mosque-interior.jpg",
    },
    {
      id: "lec-6",
      group_id: "grp-1",
      title: "مراجعة شاملة لآيات الصيام والحج (مسودة)",
      video_r2_key: null,
      pdf_r2_key: "lectures/grp-1/lec-6.pdf",
      has_video: false,
      has_pdf: true,
      scheduled_at: "2026-12-22T18:00:00.000Z",
      status: "draft",
      thumbnail_url: "/images/groups/calligraphy.jpg",
    },
  ];

  const recitations: RecitationItem[] = [
    {
      id: "rec-1",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-1",
      student_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/stu-1/baqarah-142.m4a",
      },
      teacher_reply_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/reply-1.m4a",
      },
      teacher_reply_text:
        "ما شاء الله تلاوة متقنة! أحسنت في تحقيق الغنة في (سيقول السفهاء)، فقط انتبه لإتمام ضمة الهاء في (ولّاهم).",
      rating: 9,
      created_at: "2026-12-14T16:30:00.000Z",
    },
    {
      id: "rec-2",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-2",
      student_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/stu-1/imran-33.m4a",
      },
      teacher_reply_audio: null,
      teacher_reply_text: null,
      rating: null,
      created_at: "2026-12-17T19:15:00.000Z",
    },
    {
      id: "rec-3",
      student_id: "stu-4",
      student_name: "ياسين محمد طارق",
      group_id: "grp-1",
      student_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/stu-4/baqarah-255.m4a",
      },
      teacher_reply_audio: null,
      teacher_reply_text: null,
      rating: null,
      created_at: "2026-12-16T14:10:00.000Z",
    },
    {
      id: "rec-4",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-5",
      student_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/stu-1/kahf-10.m4a",
      },
      teacher_reply_audio: {
        url: DEMO_AUDIO_DATA_URL,
        key: "recitations/reply-4.m4a",
      },
      teacher_reply_text: "فتح الله عليك، مخارج الحروف واضحة ومضبوطة، التزم بهذا المستوى الرائع.",
      rating: 10,
      created_at: "2026-12-11T17:45:00.000Z",
    },
  ];

  const exams: ExamItem[] = [
    {
      id: "exm-1",
      group_id: "grp-1",
      title: "الاختبار الشهري الأول — النصف الأول من سورة البقرة",
      scheduled_at: "2026-12-15T18:00:00.000Z",
      total_points: 30,
      has_submitted: true,
      submission_id: "sub-1",
      questions: [
        {
          id: "q-1",
          type: "mcq",
          prompt: "ما حكم النون الساكنة في قوله تعالى: (مِنْ بَعْدِ)؟",
          options: ["إظهار حلقي", "إدغام بغنة", "إقلاب", "إخفاء حقيقي"],
          correctOptionIndex: 2,
          points: 10,
        },
        {
          id: "q-2",
          type: "essay",
          prompt: "اذكر ثلاث فوائد تربوية من قصة استخلاف آدم عليه السلام في سورة البقرة.",
          maxWords: 120,
          points: 10,
        },
        {
          id: "q-3",
          type: "audio",
          prompt: "سجّل تلاوتك للآيات من (153 إلى 157) من سورة البقرة مع مراعاة المد المنفصل.",
          maxDurationSeconds: 180,
          points: 10,
        },
      ],
    },
    {
      id: "exm-2",
      group_id: "grp-2",
      title: "تقييم أحكام التجويد — سورة آل عمران (الربع الأول)",
      scheduled_at: "2026-12-20T18:00:00.000Z",
      total_points: 20,
      has_submitted: false,
      submission_id: null,
      questions: [
        {
          id: "q-4",
          type: "mcq",
          prompt: "كم حركة يُمدّ المد اللازم الحرفي في فاتحة سورة آل عمران (الم)؟",
          options: ["حركتان", "أربع حركات", "ست حركات", "حركة واحدة"],
          correctOptionIndex: 2,
          points: 10,
        },
        {
          id: "q-5",
          type: "essay",
          prompt: "اشرح الفرق بين المحكم والمتشابه كما ورد في مطلع سورة آل عمران.",
          maxWords: 100,
          points: 10,
        },
      ],
    },
    {
      id: "exm-3",
      group_id: "grp-5",
      title: "اختبار إتقان سورة الكهف",
      scheduled_at: "2026-12-25T19:00:00.000Z",
      total_points: 25,
      has_submitted: false,
      submission_id: null,
      questions: [
        {
          id: "q-6",
          type: "mcq",
          prompt: "أين يقع السكت الواجب عند حفص في أول سورة الكهف؟",
          options: ["عند كلمة (عوجاً)", "عند كلمة (قيّماً)", "عند كلمة (مرقدنا)", "عند كلمة (راق)"],
          correctOptionIndex: 0,
          points: 10,
        },
        {
          id: "q-7",
          type: "audio",
          prompt: "سجّل أول عشر آيات من سورة الكهف غيباً.",
          maxDurationSeconds: 120,
          points: 15,
        },
      ],
    },
  ];

  const submissions: ExamSubmissionItem[] = [
    {
      id: "sub-1",
      exam_id: "exm-1",
      exam_title: "الاختبار الشهري الأول — النصف الأول من سورة البقرة",
      group_id: "grp-1",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      answers: [
        { questionId: "q-1", selectedOptionIndex: 2 },
        {
          questionId: "q-2",
          essayText:
            "1- تكريم الإنسان بالعلم. 2- وجوب التوبة والاعتراف بالذنب. 3- التحذير من مداخل الشيطان.",
        },
        {
          questionId: "q-3",
          audioR2Key: "submissions/sub-1/q-3.m4a",
          audio_url: { url: DEMO_AUDIO_DATA_URL, key: "submissions/sub-1/q-3.m4a" },
        },
      ],
      auto_score: 10,
      manual_score: 18,
      total_score: 28,
      teacher_notes: "أداء متميز وإجابة وافية في التفسير والتلاوة.",
      submitted_at: "2026-12-15T19:30:00.000Z",
    },
    {
      id: "sub-2",
      exam_id: "exm-1",
      exam_title: "الاختبار الشهري الأول — النصف الأول من سورة البقرة",
      group_id: "grp-1",
      student_id: "stu-4",
      student_name: "ياسين محمد طارق",
      answers: [
        { questionId: "q-1", selectedOptionIndex: 2 },
        {
          questionId: "q-2",
          essayText: "العلم هو أساس الخلافة في الأرض، والتوبة بابها مفتوح دائماً.",
        },
        {
          questionId: "q-3",
          audioR2Key: "submissions/sub-2/q-3.m4a",
          audio_url: { url: DEMO_AUDIO_DATA_URL, key: "submissions/sub-2/q-3.m4a" },
        },
      ],
      auto_score: 10,
      manual_score: null,
      total_score: 10,
      teacher_notes: null,
      submitted_at: "2026-12-16T10:15:00.000Z",
    },
  ];

  const attendance: AttendanceItem[] = [
    {
      id: "att-1",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-1",
      date: "2026-12-16",
      status: "present",
      memorization_amount: "من الآية 200 إلى 215 (البقرة)",
      revision_amount: "الربع السابع كاملاً",
      rating: 10,
      private_notes: "منضبط جداً ومستعد للإجازة.",
    },
    {
      id: "att-2",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-1",
      date: "2026-12-13",
      status: "present",
      memorization_amount: "من الآية 185 إلى 199 (البقرة)",
      revision_amount: "صفحتان من آل عمران",
      rating: 9,
      private_notes: null,
    },
    {
      id: "att-3",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-2",
      date: "2026-12-12",
      status: "late",
      memorization_amount: "من الآية 50 إلى 62 (آل عمران)",
      revision_amount: "أول 50 آية",
      rating: 8,
      private_notes: "تأخر 10 دقائق لعذر العمل.",
    },
    {
      id: "att-4",
      student_id: "stu-4",
      student_name: "ياسين محمد طارق",
      group_id: "grp-1",
      date: "2026-12-16",
      status: "present",
      memorization_amount: "من الآية 150 إلى 163 (البقرة)",
      revision_amount: "الربع السادس",
      rating: 9,
      private_notes: null,
    },
  ];

  const payments: PaymentItem[] = [
    {
      id: "pay-1",
      student_id: "stu-1",
      group_id: "grp-1",
      amount: 250,
      coupon_id: null,
      payment_method: "vodafone_cash",
      sender_phone: "01012345678",
      receipt_r2_key: "receipts/pay-1.jpg",
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "approved",
      rejection_reason: null,
      reviewed_by: "adm-1",
      created_at: "2026-09-09T14:20:00.000Z",
    },
    {
      id: "pay-2",
      student_id: "stu-1",
      group_id: "grp-2",
      amount: 165,
      coupon_id: "cpn-1",
      payment_method: "instapay",
      sender_phone: "01012345678",
      receipt_r2_key: "receipts/pay-2.jpg",
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "approved",
      rejection_reason: null,
      reviewed_by: "sup-1",
      created_at: "2026-10-01T11:00:00.000Z",
    },
    {
      id: "pay-3",
      student_id: "stu-2",
      group_id: "grp-7",
      amount: 230,
      coupon_id: null,
      payment_method: "vodafone_cash",
      sender_phone: "01098765432",
      receipt_r2_key: "receipts/pay-3.jpg",
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "pending",
      rejection_reason: null,
      reviewed_by: null,
      created_at: "2026-12-17T09:45:00.000Z",
    },
    {
      id: "pay-4",
      student_id: "stu-4",
      group_id: "grp-3",
      amount: 240,
      coupon_id: null,
      payment_method: "instapay",
      sender_phone: "01233445566",
      receipt_r2_key: "receipts/pay-4.jpg",
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "pending",
      rejection_reason: null,
      reviewed_by: null,
      created_at: "2026-12-17T16:10:00.000Z",
    },
    {
      id: "pay-5",
      student_id: "stu-5",
      group_id: "grp-8",
      amount: 200,
      coupon_id: null,
      payment_method: "vodafone_cash",
      sender_phone: "01555667788",
      receipt_r2_key: "receipts/pay-5.jpg",
      receipt_url: "/images/receipts/receipt-sample.jpg",
      status: "rejected",
      rejection_reason: "صورة الإيصال غير واضحة، يرجى إعادة الرفع برقم العملية.",
      reviewed_by: "sup-1",
      created_at: "2026-12-12T13:20:00.000Z",
    },
  ];

  const certificates: CertificateItem[] = [
    {
      id: "cert-1",
      student_id: "stu-1",
      student_name: "عمر بن الخطاب المصري",
      group_id: "grp-5",
      group_name: "حلقة تلاوة وتجويد سورة الكهف",
      surah_or_juz: "سورة الكهف كاملةً بالتجويد",
      issued_at: "2026-12-05T10:00:00.000Z",
      download: {
        url: DEMO_CERT_DATA_URL,
        key: "certificates/cert-1.svg",
      },
    },
    {
      id: "cert-2",
      student_id: "stu-2",
      student_name: "سارة أحمد محمود",
      group_id: "grp-7",
      group_name: "حلقة النور للنساء: حفظ سورة البقرة",
      surah_or_juz: "الجزء الأول والثاني من سورة البقرة",
      issued_at: "2026-12-08T12:30:00.000Z",
      download: {
        url: DEMO_CERT_DATA_URL,
        key: "certificates/cert-2.svg",
      },
    },
  ];

  const transfers: TransferItem[] = [
    {
      id: "trf-1",
      student_id: "stu-1",
      current_group_id: "grp-2",
      target_group_id: "grp-3",
      supervisor_checked: false,
      admin_approved: false,
      status: "pending",
    },
    {
      id: "trf-2",
      student_id: "stu-4",
      current_group_id: "grp-1",
      target_group_id: "grp-4",
      supervisor_checked: true,
      admin_approved: false,
      status: "pending",
    },
  ];

  const tickets: TicketItem[] = [
    {
      id: "tkt-1",
      student_id: "stu-1",
      title: "استفسار حول موعد الاختبار النهائي لسورة البقرة",
      status: "in_progress",
      assigned_supervisor_id: "sup-1",
      created_at: "2026-12-14T11:20:00.000Z",
      messages: [
        {
          id: "msg-1",
          senderId: "stu-1",
          senderRole: "student",
          body: "السلام عليكم، هل سيكون الاختبار النهائي لسورة البقرة في نهاية الشهر أم الأسبوع القادم؟",
          createdAt: "2026-12-14T11:20:00.000Z",
        },
        {
          id: "msg-2",
          senderId: "sup-1",
          senderRole: "supervisor",
          body: "وعليكم السلام ورحمة الله، الاختبار بإذن الله يوم 28 ديسمبر الساعة 7 مساءً بتوقيت القاهرة.",
          createdAt: "2026-12-14T12:05:00.000Z",
        },
      ],
    },
    {
      id: "tkt-2",
      student_id: "stu-2",
      title: "تغيير رقم الهاتف المرتبط بالحساب",
      status: "open",
      assigned_supervisor_id: null,
      created_at: "2026-12-17T08:40:00.000Z",
      messages: [
        {
          id: "msg-3",
          senderId: "stu-2",
          senderRole: "student",
          body: "أرجو تحديث رقم الواتساب الخاص بي إلى 01055443322 لمتابعة مجموعة الحلقة.",
          createdAt: "2026-12-17T08:40:00.000Z",
        },
      ],
    },
  ];

  const events: EventItem[] = [
    {
      id: "evt-1",
      title: "المسابقة القرآنية الكبرى — حفظ عشرة أجزاء",
      description:
        "مسابقة سنوية لجميع طلاب وطالبات الأكاديمية مع جوائز قيمة وشهادات تقدير معتمدة من المشيخة.",
      event_date: "2027-01-15T17:00:00.000Z",
      created_by: "adm-1",
      thumbnail_url: "/images/events/competition.jpg",
    },
    {
      id: "evt-2",
      title: "ندوة: مفاتيح التدبر والخشوع في التلاوة",
      description:
        "لقاء مفتوح مع الشيخ محمد العريفي حول أسرار تدبر القرآن الكريم وتثبيت الحفظ المتقن.",
      event_date: "2026-12-26T19:30:00.000Z",
      created_by: "adm-1",
      thumbnail_url: "/images/events/seminar.jpg",
    },
    {
      id: "evt-3",
      title: "انطلاق برنامج التهيئة الرمضانية لحلقات الإتقان",
      description:
        "خطة مكثفة لمراجعة 5 أجزاء شهرياً استعداداً لشهر رمضان المبارك.",
      event_date: "2027-02-01T18:00:00.000Z",
      created_by: "sup-1",
      thumbnail_url: "/images/events/ramadan-event.jpg",
    },
  ];

  const coupons: CouponItem[] = [
    {
      id: "cpn-1",
      code: "RAMADAN25",
      discount_type: "discount",
      value: 25,
      max_uses: 100,
      used_count: 34,
      expires_at: "2027-06-01T00:00:00.000Z",
    },
    {
      id: "cpn-2",
      code: "QURAN50",
      discount_type: "discount",
      value: 50,
      max_uses: 50,
      used_count: 12,
      expires_at: "2027-05-01T00:00:00.000Z",
    },
    {
      id: "cpn-3",
      code: "HAFIZ100",
      discount_type: "free_scholarship",
      value: 100,
      max_uses: 20,
      used_count: 4,
      expires_at: "2027-12-31T00:00:00.000Z",
    },
  ];

  const settings: SystemSettings = {
    audio_retention_days: 90,
    predefined_rejection_reasons: [
      "صورة الإيصال غير واضحة أو مقصوصة",
      "المبلغ المحوّل لا يطابق رسوم الحلقة",
      "رقم المحفظة المرسل منها غير مطابق",
      "تم استخدام الإيصال مسبقاً",
    ],
    canned_responses: [
      {
        id: "can-1",
        title: "تأكيد موعد الاختبار",
        body: "أهلاً بك، موعد الاختبار يكون يوم الجمعة الساعة 7 مساءً عبر بوابة الاختبارات.",
      },
      {
        id: "can-2",
        title: "حل مشكلة رابط الواتساب",
        body: "تم تفعيل رابط المجموعة لك، يرجى الدخول والانضمام فوراً حيث أن الرابط يظهر مرة واحدة فقط.",
      },
      {
        id: "can-3",
        title: "تحديث البيانات",
        body: "تم تحديث بياناتك بنجاح في النظام، نتمنى لك رحلة حفظ مباركة.",
      },
    ],
  };

  const auditLogs: AuditLogItem[] = [
    {
      id: "aud-1",
      user_id: "adm-1",
      user_name: "د. عبد الرحمن السديس",
      user_email: "admin@quran-academy.com",
      user_role: "admin",
      action: "PAYMENT_APPROVED",
      details: { payment_id: "pay-1", amount: 250 },
      created_at: "2026-12-16T10:00:00.000Z",
    },
    {
      id: "aud-2",
      user_id: "sup-1",
      user_name: "أ. خالد المنصور",
      user_email: "supervisor@quran-academy.com",
      user_role: "supervisor",
      action: "TICKET_REPLIED",
      details: { ticket_id: "tkt-1" },
      created_at: "2026-12-14T12:05:00.000Z",
    },
    {
      id: "aud-3",
      user_id: "tch-1",
      user_name: "الشيخ محمد العريفي",
      user_email: "teacher@quran-academy.com",
      user_role: "teacher",
      action: "CERTIFICATE_ISSUED",
      details: { student_id: "stu-1", surah_or_juz: "سورة الكهف كاملةً بالتجويد" },
      created_at: "2026-12-05T10:00:00.000Z",
    },
  ];

  return {
    users,
    teachers,
    supervisors,
    groups,
    enrollments,
    payments,
    lectures,
    recitations,
    exams,
    submissions,
    attendance,
    certificates,
    transfers,
    tickets,
    events,
    coupons,
    settings,
    auditLogs,
  };
}

export function loadMockDb(): MockDatabase {
  try {
    const raw = localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as MockDatabase;
    }
  } catch {
    // ignore corrupted storage
  }
  const initial = createInitialDb();
  saveMockDb(initial);
  return initial;
}

export function saveMockDb(db: MockDatabase): void {
  try {
    localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // ignore quota errors
  }
}

export function resetMockDb(): MockDatabase {
  const initial = createInitialDb();
  saveMockDb(initial);
  return initial;
}

export function computeFinanceSummary(db: MockDatabase): FinanceSummary {
  const approvedPayments = db.payments.filter((p) => p.status === "approved");
  const totalRevenue = approvedPayments.reduce((sum, p) => sum + p.amount, 0);

  const teacherStats = db.teachers.map((t) => {
    const tGroups = db.groups.filter((g) => g.teacher_id === t.id && g.status !== "archived");
    const tGroupIds = new Set(tGroups.map((g) => g.id));
    const activeStudents = db.enrollments.filter(
      (e) => e.status === "active" && tGroupIds.has(e.group_id),
    ).length;

    const gross = approvedPayments
      .filter((p) => tGroupIds.has(p.group_id))
      .reduce((s, p) => s + p.amount, 0);

    const pType = t.profile?.payout_type ?? "percentage";
    const pVal = t.profile?.payout_value ?? 70;
    let calc = 0;
    if (pType === "percentage") {
      calc = Math.round((gross * pVal) / 100);
    } else if (pType === "fixed_per_student") {
      calc = activeStudents * pVal;
    } else {
      calc = tGroups.length * pVal;
    }

    return {
      teacher_id: t.id,
      name: t.name,
      email: t.email,
      status: t.status,
      payout_type: pType,
      payout_value: pVal,
      active_groups_count: tGroups.length,
      active_students_count: activeStudents,
      gross_revenue: gross,
      calculated_payout: calc,
    };
  });

  const totalPayouts = teacherStats.reduce((s, t) => s + t.calculated_payout, 0);

  return {
    period: { from: null, to: null },
    total_revenue: totalRevenue,
    total_teacher_payouts: totalPayouts,
    net_revenue: totalRevenue - totalPayouts,
    approved_payments_count: approvedPayments.length,
    teachers: teacherStats,
  };
}
