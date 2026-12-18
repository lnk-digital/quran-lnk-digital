export type UserRole = "student" | "teacher" | "supervisor" | "admin";
export type UserGender = "male" | "female";
export type UserAgeGroup = "adult" | "child";
export type UserStatus = "pending" | "active" | "suspended";
export type GroupCategory = "men" | "women" | "children";
export type GroupStatus = "active" | "archived" | "full";
export type PaymentMethod = "vodafone_cash" | "instapay";
export type PaymentStatus = "pending" | "approved" | "rejected";
export type AttendanceStatus = "present" | "absent" | "excused" | "late";
export type PayoutType = "percentage" | "fixed_per_student" | "fixed_per_group";

export interface SupervisorPermissions {
  can_manage_payments: boolean;
  can_manage_students: boolean;
  can_reset_devices: boolean;
  can_manage_tickets: boolean;
  can_manage_content: boolean;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string | null;
  role: UserRole;
  gender: UserGender;
  age_group: UserAgeGroup;
  status: UserStatus;
  device_id?: string | null;
  has_device_lock?: boolean;
  created_at?: string;
  avatar_url?: string;
  supervisor_permissions?: SupervisorPermissions;
}

export interface SurahSummary {
  surah: string;
  group_count: number;
}

export interface GroupItem {
  id: string;
  name: string;
  surah: string;
  teacher_id: string | null;
  category: GroupCategory;
  max_students: number;
  enrolled_count?: number;
  available_spots?: number;
  price: number;
  status: GroupStatus;
  whatsapp_link?: string | null;
  thumbnail_url?: string;
  teacher_name?: string;
}

export interface EnrollmentItem {
  id: string;
  group_id: string;
  group_name: string;
  surah: string;
  start_date: string;
  end_date: string | null;
  status: "active" | "cancelled";
  whatsapp_link_viewed: boolean;
  progress_percentage: number;
  thumbnail_url?: string;
  teacher_name?: string;
}

export interface PaymentItem {
  id: string;
  student_id?: string;
  group_id: string;
  amount: number;
  coupon_id: string | null;
  payment_method: PaymentMethod;
  sender_phone: string;
  receipt_r2_key: string;
  receipt_url?: string | null;
  status: PaymentStatus;
  rejection_reason: string | null;
  reviewed_by?: string | null;
  created_at: string;
}

export interface SignedUrlInfo {
  url: string;
  key: string;
  method?: string;
  expiresInSeconds?: number;
  expiresAt?: string;
}

export interface LectureItem {
  id: string;
  group_id: string;
  title: string;
  video_r2_key?: string | null;
  pdf_r2_key?: string | null;
  has_video: boolean;
  has_pdf: boolean;
  scheduled_at: string | null;
  status: "draft" | "published" | "archived";
  thumbnail_url?: string;
}

export interface RecitationItem {
  id: string;
  student_id: string;
  student_name: string;
  group_id: string;
  student_audio: SignedUrlInfo;
  teacher_reply_audio: SignedUrlInfo | null;
  teacher_reply_text: string | null;
  rating: number | null;
  created_at: string;
}

export type ExamQuestion =
  | {
      id: string;
      type: "mcq";
      prompt: string;
      options: string[];
      correctOptionIndex?: number;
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

export interface ExamItem {
  id: string;
  group_id: string;
  title: string;
  scheduled_at: string | null;
  total_points: number;
  has_submitted?: boolean;
  submission_id?: string | null;
  questions: ExamQuestion[];
}

export interface GradebookItem {
  submission_id: string;
  exam_id: string;
  exam_title: string;
  group_id: string;
  scheduled_at: string | null;
  auto_score: number | null;
  manual_score: number | null;
  total_score: number;
  max_score: number;
  teacher_notes: string | null;
  submitted_at: string;
}

export interface ExamSubmissionItem {
  id: string;
  exam_id: string;
  exam_title: string;
  group_id: string;
  student_id: string;
  student_name: string;
  answers: Array<{
    questionId: string;
    selectedOptionIndex?: number;
    essayText?: string;
    audioR2Key?: string;
    audio_url?: SignedUrlInfo | null;
  }>;
  auto_score: number | null;
  manual_score: number | null;
  total_score: number;
  teacher_notes: string | null;
  submitted_at: string;
}

export interface AttendanceItem {
  id: string;
  student_id: string;
  student_name: string;
  group_id: string;
  date: string;
  status: AttendanceStatus;
  memorization_amount: string | null;
  revision_amount: string | null;
  rating: number | null;
  private_notes?: string | null;
}

export interface CertificateItem {
  id: string;
  student_id: string;
  student_name: string;
  group_id: string;
  group_name: string;
  surah_or_juz: string;
  issued_at: string;
  download: SignedUrlInfo;
}

export interface TransferItem {
  id: string;
  student_id: string;
  current_group_id: string;
  target_group_id: string;
  supervisor_checked: boolean;
  admin_approved: boolean;
  status: "pending" | "approved" | "rejected";
}

export interface TicketMessage {
  id: string;
  senderId: string;
  senderRole: UserRole;
  body: string;
  attachmentR2Key?: string;
  createdAt: string;
}

export interface TicketItem {
  id: string;
  student_id: string;
  title: string;
  status: "open" | "in_progress" | "resolved" | "closed";
  assigned_supervisor_id: string | null;
  messages: TicketMessage[];
  created_at: string;
}

export interface EventItem {
  id: string;
  title: string;
  description: string | null;
  event_date: string;
  created_by: string | null;
  thumbnail_url?: string;
}

export interface CouponItem {
  id: string;
  code: string;
  discount_type: "discount" | "free_scholarship";
  value: number;
  max_uses: number;
  used_count: number;
  expires_at: string | null;
}

export interface TeacherAdminItem extends AuthUser {
  profile: {
    id: string;
    job: string;
    memorization_details: string;
    bio: string;
    payout_type: PayoutType;
    payout_value: number;
  } | null;
}

export interface SupervisorAdminItem extends AuthUser {
  permissions: SupervisorPermissions;
}

export interface FinanceSummary {
  period: { from: string | null; to: string | null };
  total_revenue: number;
  total_teacher_payouts: number;
  net_revenue: number;
  approved_payments_count: number;
  teachers: Array<{
    teacher_id: string;
    name: string;
    email: string;
    status: UserStatus;
    payout_type: PayoutType;
    payout_value: number;
    active_groups_count: number;
    active_students_count: number;
    gross_revenue: number;
    calculated_payout: number;
  }>;
}

export interface SystemSettings {
  audio_retention_days: number;
  predefined_rejection_reasons: string[];
  canned_responses: Array<{ id: string; title: string; body: string }>;
}

export interface AuditLogItem {
  id: string;
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  user_role: UserRole | null;
  action: string;
  details: Record<string, unknown> | null;
  created_at: string;
}
