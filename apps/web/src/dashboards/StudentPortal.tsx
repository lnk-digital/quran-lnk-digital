import {
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  CreditCard,
  ExternalLink,
  FileText,
  HelpCircle,
  MessageCircle,
  Mic,
  RefreshCw,
  Send,
  Sparkles,
  Upload,
  Video,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DashboardShell, type DashboardTab } from "@/components/DashboardShell";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError, uploadFileToPresignedUrl } from "@/lib/api";
import type {
  AttendanceItem,
  CertificateItem,
  EnrollmentItem,
  EventItem,
  ExamItem,
  GradebookItem,
  GroupItem,
  LectureItem,
  PaymentItem,
  PaymentMethod,
  RecitationItem,
  SignedUrlInfo,
  SurahSummary,
  TicketItem,
  TransferItem,
} from "@/types/api";

export function StudentPortal() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("enrolled");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Data states
  const [surahs, setSurahs] = useState<SurahSummary[]>([]);
  const [selectedSurah, setSelectedSurah] = useState("");
  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [enrollments, setEnrollments] = useState<EnrollmentItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [recitations, setRecitations] = useState<RecitationItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [gradebook, setGradebook] = useState<GradebookItem[]>([]);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);

  // Payment Modal state
  const [payGroup, setPayGroup] = useState<GroupItem | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>("vodafone_cash");
  const [senderPhone, setSenderPhone] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponPricing, setCouponPricing] = useState<{
    original_amount: number;
    discount_amount: number;
    final_amount: number;
    discount_type: "discount" | "free_scholarship";
  } | null>(null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);

  // WhatsApp Modal state
  const [whatsappModal, setWhatsappModal] = useState<{
    open: boolean;
    groupName: string;
    link: string | null;
    notice: string | null;
    error: string | null;
  }>({ open: false, groupName: "", link: null, notice: null, error: null });

  // Group lectures modal
  const [lecturesModal, setLecturesModal] = useState<{
    open: boolean;
    groupName: string;
    lectures: LectureItem[];
    mediaByLecture: Record<string, { video: SignedUrlInfo | null; pdf: SignedUrlInfo | null }>;
  }>({ open: false, groupName: "", lectures: [], mediaByLecture: {} });
  const [launchingLectureId, setLaunchingLectureId] = useState<string | null>(null);

  // Recitation upload state
  const [recGroupId, setRecGroupId] = useState("");
  const [recFile, setRecFile] = useState<File | null>(null);
  const [uploadingRec, setUploadingRec] = useState(false);

  // Exam taking modal
  const [takingExam, setTakingExam] = useState<ExamItem | null>(null);
  const [examAnswers, setExamAnswers] = useState<
    Record<string, { selectedOptionIndex?: number; essayText?: string; audioR2Key?: string }>
  >({});
  const [submittingExam, setSubmittingExam] = useState(false);

  // Transfer form state
  const [transferCurrentGroup, setTransferCurrentGroup] = useState("");
  const [transferTargetGroup, setTransferTargetGroup] = useState("");

  // Ticket form state
  const [ticketTitle, setTicketTitle] = useState("");
  const [ticketBody, setTicketBody] = useState("");
  const [replyTextByTicket, setReplyTextByTicket] = useState<Record<string, string>>({});

  const showError = (err: unknown, fallback = "حدث خطأ غير متوقع") => {
    setBanner({
      type: "error",
      text: err instanceof ApiError ? err.message : fallback,
    });
  };

  const loadAll = useCallback(async () => {
    try {
      const [
        surahsRes,
        groupsRes,
        enrollRes,
        payRes,
        recRes,
        examsRes,
        gradeRes,
        certRes,
        transRes,
        ticketsRes,
        attRes,
        eventsRes,
      ] = await Promise.all([
        api.get<{ surahs: SurahSummary[] }>("/api/groups/surahs"),
        api.get<{ groups: GroupItem[] }>("/api/groups"),
        api.get<{ enrollments: EnrollmentItem[] }>("/api/enrollments/me"),
        api.get<{ payments: PaymentItem[] }>("/api/payments/me"),
        api.get<{ recitations: RecitationItem[] }>("/api/recitations"),
        api.get<{ exams: ExamItem[] }>("/api/exams"),
        api.get<{ gradebook: GradebookItem[] }>("/api/exam-submissions/gradebook"),
        api.get<{ certificates: CertificateItem[] }>("/api/certificates"),
        api.get<{ transfers: TransferItem[] }>("/api/transfers"),
        api.get<{ tickets: TicketItem[] }>("/api/tickets"),
        api.get<{ attendance: AttendanceItem[] }>("/api/attendance"),
        api.get<{ events: EventItem[] }>("/api/events?upcoming=true"),
      ]);
      setSurahs(surahsRes.surahs);
      setGroups(groupsRes.groups);
      setEnrollments(enrollRes.enrollments);
      setPayments(payRes.payments);
      setRecitations(recRes.recitations);
      setExams(examsRes.exams);
      setGradebook(gradeRes.gradebook);
      setCertificates(certRes.certificates);
      setTransfers(transRes.transfers);
      setTickets(ticketsRes.tickets);
      setAttendance(attRes.attendance);
      setEvents(eventsRes.events);

      const firstActive = enrollRes.enrollments.find((e) => e.status === "active");
      if (firstActive) {
        setRecGroupId((prev) => prev || firstActive.group_id);
        setTransferCurrentGroup((prev) => prev || firstActive.group_id);
      }
    } catch (err) {
      showError(err, "تعذر تحميل بيانات الطالب");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredGroups = selectedSurah
    ? groups.filter((g) => g.surah === selectedSurah)
    : groups;

  const activeEnrollments = enrollments.filter((e) => e.status === "active");

  const handleValidateCoupon = async () => {
    if (!payGroup || !couponCode.trim()) return;
    try {
      const res = await api.post<{
        valid: boolean;
        coupon: { discount_type: "discount" | "free_scholarship" };
        pricing?: {
          original_amount: number;
          discount_amount: number;
          final_amount: number;
        };
      }>("/api/coupons/validate", {
        code: couponCode.trim(),
        group_id: payGroup.id,
      });
      if (res.pricing) {
        setCouponPricing({
          ...res.pricing,
          discount_type: res.coupon.discount_type,
        });
      }
      setBanner({ type: "success", text: "تم التحقق من الكوبون بنجاح." });
    } catch (err) {
      setCouponPricing(null);
      showError(err, "الكوبون غير صالح");
    }
  };

  const handleActivateScholarship = async () => {
    if (!payGroup || !couponCode.trim()) return;
    setSubmittingPay(true);
    try {
      await api.post("/api/coupons/activate-scholarship", {
        code: couponCode.trim(),
        group_id: payGroup.id,
      });
      setPayGroup(null);
      setCouponCode("");
      setCouponPricing(null);
      setBanner({
        type: "success",
        text: "تم تفعيل المنحة المجانية وتسجيلك في الحلقة بنجاح!",
      });
      await loadAll();
      setActiveTab("enrolled");
    } catch (err) {
      showError(err, "تعذر تفعيل المنحة");
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleSubmitPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!payGroup || !receiptFile) {
      setBanner({ type: "error", text: "يرجى إرفاق صورة إيصال التحويل." });
      return;
    }
    setSubmittingPay(true);
    try {
      const ext = receiptFile.name.split(".").pop()?.toLowerCase() || "jpg";
      const safeExt = ["jpg", "jpeg", "png", "webp", "pdf"].includes(ext)
        ? ext
        : "jpg";
      const uploadRes = await api.post<{
        upload_url: string;
        receipt_r2_key: string;
      }>("/api/payments/upload-url", { file_extension: safeExt });

      await uploadFileToPresignedUrl(uploadRes.upload_url, receiptFile);

      await api.post("/api/payments", {
        group_id: payGroup.id,
        payment_method: payMethod,
        sender_phone: senderPhone,
        receipt_r2_key: uploadRes.receipt_r2_key,
        ...(couponCode.trim() ? { coupon_code: couponCode.trim() } : {}),
      });

      setPayGroup(null);
      setSenderPhone("");
      setCouponCode("");
      setCouponPricing(null);
      setReceiptFile(null);
      setBanner({
        type: "success",
        text: "تم إرسال إيصال الدفع بنجاح — جاري التحقق من الدفع.",
      });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إرسال طلب الدفع");
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleOpenWhatsappLink = async (enrollment: EnrollmentItem) => {
    setWhatsappModal({
      open: true,
      groupName: enrollment.group_name,
      link: null,
      notice: null,
      error: null,
    });
    try {
      const res = await api.get<{
        whatsapp_link: string;
        notice: string;
      }>(`/api/enrollments/${enrollment.id}/whatsapp-link`);
      setWhatsappModal({
        open: true,
        groupName: enrollment.group_name,
        link: res.whatsapp_link,
        notice: res.notice,
        error: null,
      });
      await loadAll();
    } catch (err) {
      setWhatsappModal({
        open: true,
        groupName: enrollment.group_name,
        link: null,
        notice: null,
        error:
          err instanceof ApiError
            ? err.message
            : "تعذر عرض رابط الواتساب.",
      });
    }
  };

  const handleOpenLectures = async (enrollment: EnrollmentItem) => {
    try {
      const res = await api.get<{ lectures: LectureItem[] }>(
        `/api/groups/${enrollment.group_id}/lectures`,
      );
      setLecturesModal({
        open: true,
        groupName: enrollment.group_name,
        lectures: res.lectures,
        mediaByLecture: {},
      });
    } catch (err) {
      showError(err, "تعذر جلب المحاضرات");
    }
  };

  const handleLoadLectureMedia = async (lectureId: string) => {
    try {
      const res = await api.get<{
        video: SignedUrlInfo | null;
        pdf: SignedUrlInfo | null;
      }>(`/api/lectures/${lectureId}/media-url`);
      setLecturesModal((prev) => ({
        ...prev,
        mediaByLecture: {
          ...prev.mediaByLecture,
          [lectureId]: { video: res.video, pdf: res.pdf },
        },
      }));
    } catch (err) {
      showError(err, "تعذر جلب روابط المحاضرة");
    }
  };

  const handleLaunchSecurePlayer = async (lectureId: string) => {
    setLaunchingLectureId(lectureId);
    try {
      const res = await api.post<{ launch_url: string }>(
        "/api/player/launch-token",
        { lecture_id: lectureId },
      );
      window.location.href = res.launch_url;
    } catch (err) {
      showError(err, "تعذر فتح التطبيق المحمي");
    } finally {
      setLaunchingLectureId(null);
    }
  };

  const handleUploadRecitation = async (e: FormEvent) => {
    e.preventDefault();
    if (!recGroupId || !recFile) {
      setBanner({ type: "error", text: "اختر الحلقة والملف الصوتي أولاً." });
      return;
    }
    setUploadingRec(true);
    try {
      const ext = recFile.name.split(".").pop()?.toLowerCase() || "m4a";
      const up = await api.post<{ upload: { url: string; key: string } }>(
        "/api/recitations/upload-url",
        { group_id: recGroupId, file_extension: ext },
      );
      await uploadFileToPresignedUrl(up.upload.url, recFile);
      await api.post("/api/recitations", {
        group_id: recGroupId,
        student_audio_r2_key: up.upload.key,
      });
      setRecFile(null);
      setBanner({ type: "success", text: "تم رفع التلاوة بنجاح وإرسالها للمعلم." });
      await loadAll();
    } catch (err) {
      showError(err, "فشل رفع التلاوة");
    } finally {
      setUploadingRec(false);
    }
  };

  const handleExamAudioUpload = async (
    examId: string,
    questionId: string,
    file: File,
  ) => {
    try {
      const ext = file.name.split(".").pop()?.toLowerCase() || "m4a";
      const up = await api.post<{ upload: { url: string; key: string } }>(
        "/api/exam-submissions/audio-upload-url",
        { exam_id: examId, question_id: questionId, file_extension: ext },
      );
      await uploadFileToPresignedUrl(up.upload.url, file);
      setExamAnswers((prev) => ({
        ...prev,
        [questionId]: { ...prev[questionId], audioR2Key: up.upload.key },
      }));
      setBanner({ type: "success", text: "تم رفع الإجابة الصوتية بنجاح." });
    } catch (err) {
      showError(err, "فشل رفع الملف الصوتي");
    }
  };

  const handleSubmitExam = async (e: FormEvent) => {
    e.preventDefault();
    if (!takingExam) return;
    setSubmittingExam(true);
    try {
      const answers = takingExam.questions.map((q) => ({
        questionId: q.id,
        ...(examAnswers[q.id] ?? {}),
      }));
      await api.post("/api/exam-submissions", {
        exam_id: takingExam.id,
        answers,
      });
      setTakingExam(null);
      setExamAnswers({});
      setBanner({ type: "success", text: "تم تسليم الاختبار بنجاح!" });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر تسليم الاختبار");
    } finally {
      setSubmittingExam(false);
    }
  };

  const handleCreateTransfer = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/transfers", {
        current_group_id: transferCurrentGroup,
        target_group_id: transferTargetGroup,
      });
      setBanner({ type: "success", text: "تم إرسال طلب النقل بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إرسال طلب النقل");
    }
  };

  const handleCreateTicket = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/tickets", { title: ticketTitle, body: ticketBody });
      setTicketTitle("");
      setTicketBody("");
      setBanner({ type: "success", text: "تم فتح تذكرة الدعم بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر فتح التذكرة");
    }
  };

  const handleReplyTicket = async (ticketId: string) => {
    const body = replyTextByTicket[ticketId]?.trim();
    if (!body) return;
    try {
      await api.post(`/api/tickets/${ticketId}/reply`, { body });
      setReplyTextByTicket((prev) => ({ ...prev, [ticketId]: "" }));
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إرسال الرد");
    }
  };

  const tabs: DashboardTab[] = [
    { id: "enrolled", label: "حلقاتي ومصحف الإنجاز", icon: BookOpen, badge: activeEnrollments.length },
    { id: "browse", label: "تصفح السور والحلقات", icon: Sparkles },
    { id: "payments", label: "المدفوعات", icon: CreditCard },
    { id: "recitations", label: "التلاوات الصوتية", icon: Mic, badge: recitations.length },
    { id: "exams", label: "الاختبارات والدرجات", icon: ClipboardCheck, badge: exams.filter((e) => !e.has_submitted).length },
    { id: "certificates", label: "الشهادات", icon: Award, badge: certificates.length },
    { id: "transfers", label: "طلبات النقل", icon: RefreshCw },
    { id: "tickets", label: "الدعم الفني", icon: HelpCircle },
    { id: "events", label: "الفعاليات", icon: Calendar },
  ];

  const cardCls =
    "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
  const inputCls =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700";

  return (
    <DashboardShell
      title={`مرحباً ${user?.name ?? ""}`}
      subtitle="بوابة الطالب — متابعة الحفظ، التلاوات، الاختبارات، والشهادات"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
    >
      {/* 1. Enrolled Groups + Mushaf Progress */}
      {activeTab === "enrolled" && (
        <div className="space-y-6">
          {enrollments.length === 0 ? (
            <div className={cardCls + " text-center py-10"}>
              <p className="text-slate-600 dark:text-slate-400 mb-3">
                لست مسجلاً في أي حلقة حتى الآن.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab("browse")}
                className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-sm font-semibold"
              >
                تصفح الحلقات المتاحة
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {enrollments.map((enr) => (
                <div key={enr.id} className={cardCls + " flex flex-col justify-between gap-4 overflow-hidden"}>
                  <div>
                    {enr.thumbnail_url && (
                      <div className="-mx-5 -mt-5 mb-4 relative h-36 overflow-hidden">
                        <img
                          src={enr.thumbnail_url}
                          alt={enr.group_name}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                        <span className="absolute bottom-2 right-3 text-xs font-semibold text-white bg-emerald-900/80 px-2.5 py-0.5 rounded-full">
                          سورة {enr.surah}
                        </span>
                      </div>
                    )}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div>
                        <h3 className="text-lg font-bold text-emerald-900 dark:text-emerald-300">
                          {enr.group_name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          السورة / المقرر: {enr.surah}
                          {enr.teacher_name ? ` • ${enr.teacher_name}` : ""}
                        </p>
                      </div>
                      <StatusBadge status={enr.status} />
                    </div>

                    {/* مصحف الإنجاز */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                        <span className="text-emerald-800 dark:text-emerald-300">
                          مصحف الإنجاز
                        </span>
                        <span className="text-amber-600 dark:text-amber-400">
                          {Math.round(enr.progress_percentage)}%
                        </span>
                      </div>
                      <div className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-l from-emerald-700 to-amber-500 transition-all duration-500"
                          style={{ width: `${Math.min(100, Math.max(0, enr.progress_percentage))}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {enr.status === "active" && (
                    <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleOpenLectures(enr)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                      >
                        <Video className="w-3.5 h-3.5" />
                        <span>المحاضرات والملفات</span>
                      </button>
                      <button
                        type="button"
                        disabled={enr.whatsapp_link_viewed}
                        onClick={() => handleOpenWhatsappLink(enr)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition ${
                          enr.whatsapp_link_viewed
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-400 border-slate-200 dark:border-slate-700 cursor-not-allowed"
                            : "bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800 hover:bg-amber-100"
                        }`}
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>
                          {enr.whatsapp_link_viewed
                            ? "تم عرض رابط الواتساب"
                            : "رابط مجموعة الواتساب (مرة واحدة)"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Attendance log */}
          {attendance.length > 0 && (
            <div className={cardCls}>
              <h3 className="text-base font-bold text-slate-800 dark:text-slate-100 mb-3">
                سجل الحضور والمتابعة اليومية
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-2">التاريخ</th>
                      <th className="py-2 px-2">الحالة</th>
                      <th className="py-2 px-2">مقدار الحفظ</th>
                      <th className="py-2 px-2">المراجعة</th>
                      <th className="py-2 px-2">التقييم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {attendance.map((a) => (
                      <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 px-2">{a.date}</td>
                        <td className="py-2 px-2"><StatusBadge status={a.status} /></td>
                        <td className="py-2 px-2">{a.memorization_amount ?? "—"}</td>
                        <td className="py-2 px-2">{a.revision_amount ?? "—"}</td>
                        <td className="py-2 px-2 font-semibold text-amber-600">
                          {a.rating ? `${a.rating}/10` : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Browse Surahs & Groups */}
      {activeTab === "browse" && (
        <div className="space-y-5">
          <div className={cardCls + " flex flex-wrap items-center gap-3"}>
            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              تصفية حسب السورة:
            </label>
            <select
              value={selectedSurah}
              onChange={(e) => setSelectedSurah(e.target.value)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm"
            >
              <option value="">كل السور المتاحة لفئتك</option>
              {surahs.map((s) => (
                <option key={s.surah} value={s.surah}>
                  {s.surah} ({s.group_count})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredGroups.map((g) => (
              <div key={g.id} className={cardCls + " flex flex-col justify-between gap-4 overflow-hidden"}>
                <div>
                  {g.thumbnail_url && (
                    <div className="-mx-5 -mt-5 mb-3.5 relative h-36 overflow-hidden">
                      <img
                        src={g.thumbnail_url}
                        alt={g.name}
                        className="w-full h-full object-cover transition-transform duration-300 hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-transparent to-transparent" />
                      <span className="absolute bottom-2 right-3 text-xs font-semibold text-white bg-emerald-900/80 px-2.5 py-0.5 rounded-full">
                        سورة {g.surah}
                      </span>
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-emerald-900 dark:text-emerald-300">
                      {g.name}
                    </h3>
                    <StatusBadge status={g.status} />
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    السورة: {g.surah}
                    {g.teacher_name ? ` • ${g.teacher_name}` : ""}
                  </p>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>المقاعد المتاحة: {g.available_spots ?? g.max_students}</span>
                    <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                      {g.price} ج.م
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPayGroup(g);
                    setCouponPricing(null);
                    setCouponCode("");
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold transition"
                >
                  الاشتراك والدفع
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Payments History */}
      {activeTab === "payments" && (
        <div className={cardCls}>
          <h3 className="text-base font-bold mb-4">سجل المدفوعات</h3>
          {payments.length === 0 ? (
            <p className="text-sm text-slate-500">لا توجد مدفوعات مسجلة.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-2">المبلغ</th>
                    <th className="py-2 px-2">الوسيلة</th>
                    <th className="py-2 px-2">رقم المحول</th>
                    <th className="py-2 px-2">الحالة</th>
                    <th className="py-2 px-2">ملاحظة / سبب الرفض</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2 px-2 font-semibold">{p.amount} ج.م</td>
                      <td className="py-2 px-2">
                        {p.payment_method === "vodafone_cash" ? "فودافون كاش" : "إنستاباي"}
                      </td>
                      <td className="py-2 px-2" dir="ltr">{p.sender_phone}</td>
                      <td className="py-2 px-2">
                        <StatusBadge status={p.status} />
                      </td>
                      <td className="py-2 px-2 text-rose-600 dark:text-rose-400">
                        {p.rejection_reason ?? (p.status === "pending" ? "جاري التحقق من الدفع" : "—")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 4. Audio Recitations */}
      {activeTab === "recitations" && (
        <div className="space-y-6">
          <form onSubmit={handleUploadRecitation} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إرسال تلاوة صوتية جديدة</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">الحلقة</label>
                <select
                  value={recGroupId}
                  onChange={(e) => setRecGroupId(e.target.value)}
                  className={inputCls}
                  required
                >
                  <option value="">اختر الحلقة</option>
                  {activeEnrollments.map((e) => (
                    <option key={e.id} value={e.group_id}>
                      {e.group_name} ({e.surah})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ملف التلاوة الصوتي</label>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={(e) => setRecFile(e.target.files?.[0] ?? null)}
                  className={inputCls}
                  required
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={uploadingRec}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold"
            >
              <Upload className="w-4 h-4" />
              <span>{uploadingRec ? "جاري الرفع..." : "رفع وإرسال التلاوة"}</span>
            </button>
          </form>

          <div className="space-y-4">
            {recitations.map((r) => (
              <div key={r.id} className={cardCls + " space-y-3"}>
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>تاريخ الإرسال: {new Date(r.created_at).toLocaleDateString("ar-EG")}</span>
                  {r.rating !== null && (
                    <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                      التقييم: {r.rating}/10
                    </span>
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold mb-1">تلاوتك:</p>
                  <audio controls src={r.student_audio.url} className="w-full h-9" />
                </div>
                {(r.teacher_reply_audio || r.teacher_reply_text) && (
                  <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3 space-y-2">
                    <p className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                      ملاحظات المعلم:
                    </p>
                    {r.teacher_reply_text && (
                      <p className="text-sm text-slate-700 dark:text-slate-200">
                        {r.teacher_reply_text}
                      </p>
                    )}
                    {r.teacher_reply_audio && (
                      <audio controls src={r.teacher_reply_audio.url} className="w-full h-9" />
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Exams & Gradebook */}
      {activeTab === "exams" && (
        <div className="space-y-6">
          <div className={cardCls}>
            <h3 className="text-base font-bold mb-4">الاختبارات المتاحة</h3>
            {exams.length === 0 ? (
              <p className="text-sm text-slate-500">لا توجد اختبارات مستحقة حالياً.</p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {exams.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex items-center justify-between gap-3"
                  >
                    <div>
                      <h4 className="font-bold text-sm">{ex.title}</h4>
                      <p className="text-xs text-slate-500">
                        إجمالي الدرجات: {ex.total_points} | الأسئلة: {ex.questions.length}
                      </p>
                    </div>
                    {ex.has_submitted ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        تم التسليم
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setTakingExam(ex);
                          setExamAnswers({});
                        }}
                        className="px-3 py-1.5 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
                      >
                        بدء الاختبار
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className={cardCls}>
            <h3 className="text-base font-bold mb-4">سجل الدرجات (Gradebook)</h3>
            {gradebook.length === 0 ? (
              <p className="text-sm text-slate-500">لا توجد درجات مرصودة بعد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-2">الاختبار</th>
                      <th className="py-2 px-2">التصحيح التلقائي</th>
                      <th className="py-2 px-2">التصحيح اليدوي</th>
                      <th className="py-2 px-2">المجموع</th>
                      <th className="py-2 px-2">ملاحظات المعلم</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gradebook.map((g) => (
                      <tr key={g.submission_id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 px-2 font-semibold">{g.exam_title}</td>
                        <td className="py-2 px-2">{g.auto_score ?? 0}</td>
                        <td className="py-2 px-2">{g.manual_score ?? "قيد المراجعة"}</td>
                        <td className="py-2 px-2 font-bold text-emerald-700 dark:text-emerald-400">
                          {g.total_score} / {g.max_score}
                        </td>
                        <td className="py-2 px-2">{g.teacher_notes ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. Certificates */}
      {activeTab === "certificates" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {certificates.length === 0 ? (
            <div className={cardCls + " col-span-full text-center text-sm text-slate-500"}>
              لم تصدر لك شهادات بعد.
            </div>
          ) : (
            certificates.map((cert) => (
              <div key={cert.id} className={cardCls + " flex items-center justify-between gap-4"}>
                <div>
                  <h4 className="font-bold text-emerald-900 dark:text-emerald-300">
                    شهادة إتمام: {cert.surah_or_juz}
                  </h4>
                  <p className="text-xs text-slate-500 mt-1">
                    الحلقة: {cert.group_name} — {new Date(cert.issued_at).toLocaleDateString("ar-EG")}
                  </p>
                </div>
                <a
                  href={cert.download.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
                >
                  <FileText className="w-4 h-4" />
                  <span>تحميل PDF</span>
                </a>
              </div>
            ))
          )}
        </div>
      )}

      {/* 7. Transfers */}
      {activeTab === "transfers" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateTransfer} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">طلب نقل إلى حلقة أخرى</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">الحلقة الحالية</label>
                <select
                  value={transferCurrentGroup}
                  onChange={(e) => setTransferCurrentGroup(e.target.value)}
                  className={inputCls}
                  required
                >
                  <option value="">اختر الحلقة الحالية</option>
                  {activeEnrollments.map((e) => (
                    <option key={e.id} value={e.group_id}>
                      {e.group_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">الحلقة المطلوبة</label>
                <select
                  value={transferTargetGroup}
                  onChange={(e) => setTransferTargetGroup(e.target.value)}
                  className={inputCls}
                  required
                >
                  <option value="">اختر الحلقة المستهدفة</option>
                  {groups
                    .filter((g) => g.id !== transferCurrentGroup)
                    .map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.surah})
                      </option>
                    ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              إرسال طلب النقل
            </button>
          </form>

          <div className={cardCls}>
            <h3 className="text-base font-bold mb-3">طلبات النقل السابقة</h3>
            <div className="space-y-2">
              {transfers.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between p-3 rounded-xl border border-slate-100 dark:border-slate-800 text-xs"
                >
                  <span>من {t.current_group_id} إلى {t.target_group_id}</span>
                  <div className="flex items-center gap-2">
                    <span>فحص المشرف: {t.supervisor_checked ? "تم" : "قيد الانتظار"}</span>
                    <StatusBadge status={t.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 8. Support Tickets */}
      {activeTab === "tickets" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateTicket} className={cardCls + " space-y-3"}>
            <h3 className="text-base font-bold">فتح تذكرة دعم جديدة</h3>
            <input
              type="text"
              required
              minLength={3}
              placeholder="عنوان المشكلة أو الاستفسار"
              value={ticketTitle}
              onChange={(e) => setTicketTitle(e.target.value)}
              className={inputCls}
            />
            <textarea
              required
              rows={3}
              placeholder="اكتب تفاصيل رسالتك..."
              value={ticketBody}
              onChange={(e) => setTicketBody(e.target.value)}
              className={inputCls}
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              <Send className="w-3.5 h-3.5" />
              <span>إرسال التذكرة</span>
            </button>
          </form>

          <div className="space-y-4">
            {tickets.map((t) => (
              <div key={t.id} className={cardCls + " space-y-3"}>
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm">{t.title}</h4>
                  <StatusBadge status={t.status} />
                </div>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {t.messages.map((m) => (
                    <div
                      key={m.id}
                      className={`p-3 rounded-xl text-xs ${
                        m.senderRole === "student"
                          ? "bg-slate-100 dark:bg-slate-800"
                          : "bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800"
                      }`}
                    >
                      <span className="font-bold block mb-1">
                        {m.senderRole === "student" ? "أنت" : "فريق الدعم"}
                      </span>
                      <p>{m.body}</p>
                    </div>
                  ))}
                </div>
                {t.status !== "closed" && (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="اكتب رداً..."
                      value={replyTextByTicket[t.id] ?? ""}
                      onChange={(e) =>
                        setReplyTextByTicket((prev) => ({ ...prev, [t.id]: e.target.value }))
                      }
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => handleReplyTicket(t.id)}
                      className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold shrink-0"
                    >
                      رد
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 9. Events */}
      {activeTab === "events" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {events.length === 0 ? (
            <div className={cardCls + " col-span-full text-center text-sm text-slate-500"}>
              لا توجد فعاليات قادمة حالياً.
            </div>
          ) : (
            events.map((ev) => (
              <div key={ev.id} className={cardCls + " overflow-hidden"}>
                {ev.thumbnail_url && (
                  <img
                    src={ev.thumbnail_url}
                    alt={ev.title}
                    className="w-[calc(100%+2.5rem)] max-w-none -mx-5 -mt-5 mb-4 h-40 object-cover"
                  />
                )}
                <h4 className="font-bold text-emerald-900 dark:text-emerald-300">{ev.title}</h4>
                <p className="text-xs text-amber-600 mt-1">
                  الموعد: {new Date(ev.event_date).toLocaleString("ar-EG")}
                </p>
                {ev.description && (
                  <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{ev.description}</p>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Payment & Coupon Modal */}
      <Modal
        open={Boolean(payGroup)}
        onClose={() => setPayGroup(null)}
        title={`الاشتراك في: ${payGroup?.name ?? ""}`}
      >
        {payGroup && (
          <form onSubmit={handleSubmitPayment} className="space-y-4">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs space-y-1">
              <p className="font-bold text-amber-900 dark:text-amber-300">
                الرسوم الأساسية: {payGroup.price} ج.م
              </p>
              {couponPricing && (
                <p className="text-emerald-800 dark:text-emerald-300 font-semibold">
                  بعد الخصم: {couponPricing.final_amount} ج.م (خصم {couponPricing.discount_amount} ج.م)
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">كود الخصم أو المنحة (اختياري)</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={couponCode}
                  onChange={(e) => setCouponCode(e.target.value)}
                  className={inputCls}
                  placeholder="أدخل الكود"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={handleValidateCoupon}
                  className="px-3 py-2 rounded-xl border border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-semibold shrink-0"
                >
                  تحقق
                </button>
              </div>
              {couponPricing?.discount_type === "free_scholarship" && (
                <button
                  type="button"
                  disabled={submittingPay}
                  onClick={handleActivateScholarship}
                  className="mt-2 w-full py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold"
                >
                  تفعيل المنحة المجانية والانضمام فوراً
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">وسيلة الدفع</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className={inputCls}
                >
                  <option value="vodafone_cash">فودافون كاش</option>
                  <option value="instapay">إنستاباي</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">رقم المحول منه</label>
                <input
                  type="tel"
                  required
                  value={senderPhone}
                  onChange={(e) => setSenderPhone(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1">صورة إيصال التحويل</label>
              <input
                type="file"
                accept="image/*,.pdf"
                required
                onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                className={inputCls}
              />
            </div>

            <button
              type="submit"
              disabled={submittingPay}
              className="w-full py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              {submittingPay ? "جاري الرفع والإرسال..." : "إرسال إيصال الدفع"}
            </button>
          </form>
        )}
      </Modal>

      {/* One-Time WhatsApp Link Modal */}
      <Modal
        open={whatsappModal.open}
        onClose={() =>
          setWhatsappModal({ open: false, groupName: "", link: null, notice: null, error: null })
        }
        title={`رابط مجموعة الواتساب — ${whatsappModal.groupName}`}
      >
        {whatsappModal.error ? (
          <div className="rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-4 text-sm text-rose-800 dark:text-rose-200">
            {whatsappModal.error}
          </div>
        ) : whatsappModal.link ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-900 dark:text-amber-200">
              {whatsappModal.notice ?? "هذا الرابط متاح للعرض مرة واحدة فقط. يرجى الانضمام الآن."}
            </div>
            <a
              href={whatsappModal.link}
              target="_blank"
              rel="noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-semibold"
            >
              <ExternalLink className="w-4 h-4" />
              <span>فتح مجموعة الواتساب</span>
            </a>
          </div>
        ) : (
          <p className="text-sm text-slate-500">جاري تحميل الرابط...</p>
        )}
      </Modal>

      {/* Group Lectures Modal */}
      <Modal
        open={lecturesModal.open}
        onClose={() =>
          setLecturesModal({ open: false, groupName: "", lectures: [], mediaByLecture: {} })
        }
        title={`محاضرات وملفات — ${lecturesModal.groupName}`}
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          {lecturesModal.lectures.length === 0 ? (
            <p className="text-sm text-slate-500">لا توجد محاضرات منشورة حالياً.</p>
          ) : (
            lecturesModal.lectures.map((lec) => {
              const media = lecturesModal.mediaByLecture[lec.id];
              return (
                <div
                  key={lec.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="font-bold text-sm">{lec.title}</h4>
                    <div className="flex items-center gap-2 flex-wrap">
                      {lec.has_video && (
                        <button
                          type="button"
                          disabled={launchingLectureId === lec.id}
                          onClick={() => handleLaunchSecurePlayer(lec.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white text-xs font-semibold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>
                            {launchingLectureId === lec.id
                              ? "جاري الفتح..."
                              : "مشاهدة في التطبيق المحمي"}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleLoadLectureMedia(lec.id)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
                      >
                        عرض الوسائط
                      </button>
                    </div>
                  </div>
                  {media && (
                    <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                      {media.video && (
                        <video controls src={media.video.url} className="w-full rounded-xl max-h-64 bg-black" />
                      )}
                      {media.pdf && (
                        <a
                          href={media.pdf.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>تحميل ملف PDF</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </Modal>

      {/* Take Exam Modal */}
      <Modal
        open={Boolean(takingExam)}
        onClose={() => setTakingExam(null)}
        title={`اختبار: ${takingExam?.title ?? ""}`}
        maxWidthClass="max-w-2xl"
      >
        {takingExam && (
          <form onSubmit={handleSubmitExam} className="space-y-5">
            {takingExam.questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>سؤال {idx + 1}</span>
                  <span>{q.points} درجة</span>
                </div>
                <p className="font-semibold text-sm">{q.prompt}</p>

                {q.type === "mcq" && (
                  <div className="space-y-1.5 pt-1">
                    {q.options.map((opt, optIdx) => (
                      <label key={optIdx} className="flex items-center gap-2 text-sm cursor-pointer">
                        <input
                          type="radio"
                          name={`q-${q.id}`}
                          checked={examAnswers[q.id]?.selectedOptionIndex === optIdx}
                          onChange={() =>
                            setExamAnswers((prev) => ({
                              ...prev,
                              [q.id]: { ...prev[q.id], selectedOptionIndex: optIdx },
                            }))
                          }
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                )}

                {q.type === "essay" && (
                  <textarea
                    rows={3}
                    value={examAnswers[q.id]?.essayText ?? ""}
                    onChange={(e) =>
                      setExamAnswers((prev) => ({
                        ...prev,
                        [q.id]: { ...prev[q.id], essayText: e.target.value },
                      }))
                    }
                    className={inputCls}
                    placeholder="اكتب إجابتك هنا..."
                  />
                )}

                {q.type === "audio" && (
                  <div className="space-y-2">
                    <input
                      type="file"
                      accept="audio/*"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleExamAudioUpload(takingExam.id, q.id, file);
                      }}
                      className={inputCls}
                    />
                    {examAnswers[q.id]?.audioR2Key && (
                      <p className="text-xs text-emerald-700 font-semibold">
                        تم رفع التسجيل الصوتي بنجاح
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}

            <button
              type="submit"
              disabled={submittingExam}
              className="w-full py-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-sm font-semibold"
            >
              {submittingExam ? "جاري التسليم..." : "تسليم الاختبار"}
            </button>
          </form>
        )}
      </Modal>
    </DashboardShell>
  );
}
