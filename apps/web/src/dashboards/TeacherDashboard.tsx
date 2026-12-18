import {
  Award,
  Bell,
  BookOpen,
  CalendarCheck,
  ClipboardCheck,
  Mic,
  Plus,
  Trash2,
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
  AttendanceStatus,
  CertificateItem,
  ExamItem,
  ExamQuestion,
  ExamSubmissionItem,
  GroupCategory,
  GroupItem,
  LectureItem,
  RecitationItem,
} from "@/types/api";

export function TeacherDashboard() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("groups");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [groups, setGroups] = useState<GroupItem[]>([]);
  const [lectures, setLectures] = useState<LectureItem[]>([]);
  const [recitations, setRecitations] = useState<RecitationItem[]>([]);
  const [exams, setExams] = useState<ExamItem[]>([]);
  const [submissions, setSubmissions] = useState<ExamSubmissionItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [certificates, setCertificates] = useState<CertificateItem[]>([]);

  // Create Group form
  const [gName, setGName] = useState("");
  const [gSurah, setGSurah] = useState("");
  const [gCategory, setGCategory] = useState<GroupCategory>("men");
  const [gMax, setGMax] = useState(20);
  const [gPrice, setGPrice] = useState(200);
  const [gWhatsapp, setGWhatsapp] = useState("");

  // Announcement Modal
  const [announceGroup, setAnnounceGroup] = useState<GroupItem | null>(null);
  const [annTitle, setAnnTitle] = useState("");
  const [annBody, setAnnBody] = useState("");

  // Lecture Upload form
  const [lecGroupId, setLecGroupId] = useState("");
  const [lecTitle, setLecTitle] = useState("");
  const [lecScheduledAt, setLecScheduledAt] = useState("");
  const [lecStatus, setLecStatus] = useState<"draft" | "published">("published");
  const [lecVideoFile, setLecVideoFile] = useState<File | null>(null);
  const [lecPdfFile, setLecPdfFile] = useState<File | null>(null);
  const [uploadingLec, setUploadingLec] = useState(false);

  // Recitation reply state
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [replyRating, setReplyRating] = useState<Record<string, number>>({});
  const [replyAudioFile, setReplyAudioFile] = useState<Record<string, File | null>>({});

  // Exam builder state
  const [exGroupId, setExGroupId] = useState("");
  const [exTitle, setExTitle] = useState("");
  const [exScheduledAt, setExScheduledAt] = useState("");
  const [exQuestions, setExQuestions] = useState<ExamQuestion[]>([
    {
      id: "q-1",
      type: "mcq",
      prompt: "",
      options: ["", ""],
      correctOptionIndex: 0,
      points: 10,
    },
  ]);

  // Grading state
  const [gradeScores, setGradeScores] = useState<Record<string, number>>({});
  const [gradeNotes, setGradeNotes] = useState<Record<string, string>>({});

  // Attendance & Progress state
  const [attGroupId, setAttGroupId] = useState("");
  const [attStudentId, setAttStudentId] = useState("");
  const [attDate, setAttDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [attStatus, setAttStatus] = useState<AttendanceStatus>("present");
  const [attMem, setAttMem] = useState("");
  const [attRev, setAttRev] = useState("");
  const [attRating, setAttRating] = useState(10);
  const [attPrivateNotes, setAttPrivateNotes] = useState("");
  const [progressPct, setProgressPct] = useState(0);

  // Certificate state
  const [certGroupId, setCertGroupId] = useState("");
  const [certStudentId, setCertStudentId] = useState("");
  const [certSurah, setCertSurah] = useState("");
  const [certFile, setCertFile] = useState<File | null>(null);
  const [uploadingCert, setUploadingCert] = useState(false);

  const showError = (err: unknown, fallback = "حدث خطأ غير متوقع") => {
    setBanner({
      type: "error",
      text: err instanceof ApiError ? err.message : fallback,
    });
  };

  const loadAll = useCallback(async () => {
    if (!user) return;
    try {
      const [gRes, lRes, rRes, eRes, sRes, aRes, cRes] = await Promise.all([
        api.get<{ groups: GroupItem[] }>(`/api/groups?teacher_id=${user.id}`),
        api.get<{ lectures: LectureItem[] }>("/api/lectures"),
        api.get<{ recitations: RecitationItem[] }>("/api/recitations"),
        api.get<{ exams: ExamItem[] }>("/api/exams"),
        api.get<{ submissions: ExamSubmissionItem[] }>("/api/exam-submissions"),
        api.get<{ attendance: AttendanceItem[] }>("/api/attendance"),
        api.get<{ certificates: CertificateItem[] }>("/api/certificates"),
      ]);
      setGroups(gRes.groups);
      setLectures(lRes.lectures);
      setRecitations(rRes.recitations);
      setExams(eRes.exams);
      setSubmissions(sRes.submissions);
      setAttendance(aRes.attendance);
      setCertificates(cRes.certificates);

      const firstGroup = gRes.groups[0]?.id ?? "";
      if (firstGroup) {
        setLecGroupId((p) => p || firstGroup);
        setExGroupId((p) => p || firstGroup);
        setAttGroupId((p) => p || firstGroup);
        setCertGroupId((p) => p || firstGroup);
      }
    } catch (err) {
      showError(err, "تعذر تحميل بيانات المعلم");
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleCreateGroup = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/groups", {
        name: gName,
        surah: gSurah,
        category: gCategory,
        max_students: Number(gMax),
        price: Number(gPrice),
        whatsapp_link: gWhatsapp.trim() || null,
        status: "active",
      });
      setGName("");
      setGSurah("");
      setGWhatsapp("");
      setBanner({ type: "success", text: "تم إنشاء الحلقة بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إنشاء الحلقة");
    }
  };

  const handleDeleteGroup = async (groupId: string) => {
    try {
      await api.delete(`/api/groups/${groupId}`);
      setBanner({ type: "success", text: "تم حذف الحلقة." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر حذف الحلقة");
    }
  };

  const handleSendAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    if (!announceGroup) return;
    try {
      const res = await api.post<{ recipients_count: number }>(
        `/api/groups/${announceGroup.id}/announcements`,
        { title: annTitle, body: annBody },
      );
      setAnnounceGroup(null);
      setAnnTitle("");
      setAnnBody("");
      setBanner({
        type: "success",
        text: `تم إرسال التنبيه إلى طلاب الحلقة (${res.recipients_count} مستلم).`,
      });
    } catch (err) {
      showError(err, "تعذر إرسال التنبيه");
    }
  };

  const handleCreateLecture = async (e: FormEvent) => {
    e.preventDefault();
    if (!lecGroupId || !lecTitle.trim()) return;
    setUploadingLec(true);
    try {
      let videoKey: string | null = null;
      let pdfKey: string | null = null;

      if (lecVideoFile) {
        const ext = lecVideoFile.name.split(".").pop()?.toLowerCase() || "mp4";
        const up = await api.post<{ upload: { url: string; key: string; contentType?: string } }>(
          "/api/lectures/upload-url",
          { group_id: lecGroupId, media_type: "video", file_extension: ext },
        );
        await uploadFileToPresignedUrl(
          up.upload.url,
          lecVideoFile,
          up.upload.contentType ?? "video/mp4",
        );
        videoKey = up.upload.key;
      }

      if (lecPdfFile) {
        const up = await api.post<{ upload: { url: string; key: string } }>(
          "/api/lectures/upload-url",
          { group_id: lecGroupId, media_type: "pdf", file_extension: "pdf" },
        );
        await uploadFileToPresignedUrl(up.upload.url, lecPdfFile);
        pdfKey = up.upload.key;
      }

      await api.post("/api/lectures", {
        group_id: lecGroupId,
        title: lecTitle,
        video_r2_key: videoKey,
        pdf_r2_key: pdfKey,
        scheduled_at: lecScheduledAt ? new Date(lecScheduledAt).toISOString() : null,
        status: lecStatus,
      });

      setLecTitle("");
      setLecScheduledAt("");
      setLecVideoFile(null);
      setLecPdfFile(null);
      setBanner({ type: "success", text: "تم رفع وإنشاء المحاضرة بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر رفع المحاضرة");
    } finally {
      setUploadingLec(false);
    }
  };

  const handlePublishLecture = async (lec: LectureItem) => {
    try {
      await api.patch(`/api/lectures/${lec.id}`, {
        status: lec.status === "published" ? "draft" : "published",
      });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر تحديث حالة المحاضرة");
    }
  };

  const handleDeleteLecture = async (id: string) => {
    try {
      await api.delete(`/api/lectures/${id}`);
      await loadAll();
    } catch (err) {
      showError(err, "تعذر حذف المحاضرة");
    }
  };

  const handleReplyRecitation = async (recId: string) => {
    try {
      let audioKey: string | undefined;
      const file = replyAudioFile[recId];
      if (file) {
        const ext = file.name.split(".").pop()?.toLowerCase() || "m4a";
        const up = await api.post<{ upload: { url: string; key: string } }>(
          `/api/recitations/${recId}/reply-upload-url`,
          { file_extension: ext },
        );
        await uploadFileToPresignedUrl(up.upload.url, file);
        audioKey = up.upload.key;
      }

      await api.patch(`/api/recitations/${recId}/reply`, {
        ...(audioKey ? { teacher_reply_audio_r2_key: audioKey } : {}),
        ...(replyText[recId] ? { teacher_reply_text: replyText[recId] } : {}),
        ...(replyRating[recId] ? { rating: Number(replyRating[recId]) } : {}),
      });

      setBanner({ type: "success", text: "تم إرسال ردك وتقييمك للطالب." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إرسال الرد");
    }
  };

  const handleCreateExam = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/exams", {
        group_id: exGroupId,
        title: exTitle,
        scheduled_at: exScheduledAt ? new Date(exScheduledAt).toISOString() : null,
        questions: exQuestions,
      });
      setExTitle("");
      setExScheduledAt("");
      setBanner({ type: "success", text: "تم إنشاء الاختبار بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إنشاء الاختبار");
    }
  };

  const handleGradeSubmission = async (submissionId: string) => {
    try {
      await api.patch(`/api/exam-submissions/${submissionId}/grade`, {
        manual_score: gradeScores[submissionId] ?? 0,
        teacher_notes: gradeNotes[submissionId] ?? "",
      });
      setBanner({ type: "success", text: "تم رصد الدرجة وإشعار الطالب." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر رصد الدرجة");
    }
  };

  const handleLogAttendance = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/attendance", {
        student_id: attStudentId,
        group_id: attGroupId,
        date: attDate,
        status: attStatus,
        memorization_amount: attMem || null,
        revision_amount: attRev || null,
        rating: Number(attRating),
        private_notes: attPrivateNotes || null,
      });
      setBanner({ type: "success", text: "تم تسجيل الحضور والملاحظات السرية بنجاح." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر تسجيل الحضور");
    }
  };

  const handleUpdateProgress = async () => {
    if (!attStudentId || !attGroupId) return;
    try {
      await api.patch("/api/attendance/progress", {
        student_id: attStudentId,
        group_id: attGroupId,
        progress_percentage: Number(progressPct),
      });
      setBanner({ type: "success", text: "تم تحديث نسبة مصحف الإنجاز بنجاح." });
    } catch (err) {
      showError(err, "تعذر تحديث نسبة الإنجاز");
    }
  };

  const handleIssueCertificate = async (e: FormEvent) => {
    e.preventDefault();
    if (!certFile || !certGroupId || !certStudentId) return;
    setUploadingCert(true);
    try {
      const up = await api.post<{ upload: { url: string; key: string } }>(
        "/api/certificates/upload-url",
        { student_id: certStudentId, group_id: certGroupId },
      );
      await uploadFileToPresignedUrl(up.upload.url, certFile);
      await api.post("/api/certificates", {
        student_id: certStudentId,
        group_id: certGroupId,
        surah_or_juz: certSurah,
        pdf_r2_key: up.upload.key,
      });
      setCertSurah("");
      setCertFile(null);
      setBanner({ type: "success", text: "تم إصدار الشهادة وإرسالها للطالب." });
      await loadAll();
    } catch (err) {
      showError(err, "تعذر إصدار الشهادة");
    } finally {
      setUploadingCert(false);
    }
  };

  const tabs: DashboardTab[] = [
    { id: "groups", label: "حلقاتي والتنبيهات", icon: BookOpen, badge: groups.length },
    { id: "lectures", label: "المحاضرات والملفات", icon: Video, badge: lectures.length },
    { id: "recitations", label: "مراجعة التلاوات", icon: Mic, badge: recitations.filter((r) => r.rating === null).length },
    { id: "exams", label: "الاختبارات والتصحيح", icon: ClipboardCheck },
    { id: "attendance", label: "الحضور ومصحف الإنجاز", icon: CalendarCheck },
    { id: "certificates", label: "إصدار الشهادات", icon: Award },
  ];

  const cardCls =
    "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
  const inputCls =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700";

  return (
    <DashboardShell
      title={`لوحة المعلم — ${user?.name ?? ""}`}
      subtitle="إدارة الحلقات، المحاضرات، التلاوات، الاختبارات، والحضور اليومي"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
    >
      {/* 1. Groups & Announcements */}
      {activeTab === "groups" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateGroup} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إنشاء حلقة جديدة</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                required
                placeholder="اسم الحلقة"
                value={gName}
                onChange={(e) => setGName(e.target.value)}
                className={inputCls}
              />
              <input
                type="text"
                required
                placeholder="السورة / المقرر"
                value={gSurah}
                onChange={(e) => setGSurah(e.target.value)}
                className={inputCls}
              />
              <select
                value={gCategory}
                onChange={(e) => setGCategory(e.target.value as GroupCategory)}
                className={inputCls}
              >
                <option value="men">رجال</option>
                <option value="women">نساء</option>
                <option value="children">أطفال</option>
              </select>
              <input
                type="number"
                min={1}
                placeholder="الحد الأقصى للطلاب"
                value={gMax}
                onChange={(e) => setGMax(Number(e.target.value))}
                className={inputCls}
              />
              <input
                type="number"
                min={0}
                placeholder="الرسوم"
                value={gPrice}
                onChange={(e) => setGPrice(Number(e.target.value))}
                className={inputCls}
              />
              <input
                type="url"
                placeholder="رابط مجموعة الواتساب (اختياري)"
                value={gWhatsapp}
                onChange={(e) => setGWhatsapp(e.target.value)}
                className={inputCls}
                dir="ltr"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              <Plus className="w-4 h-4" />
              <span>إنشاء الحلقة</span>
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {groups.map((g) => (
              <div key={g.id} className={cardCls + " space-y-3 overflow-hidden"}>
                {g.thumbnail_url && (
                  <img
                    src={g.thumbnail_url}
                    alt={g.name}
                    className="w-[calc(100%+2.5rem)] max-w-none -mx-5 -mt-5 mb-3 h-32 object-cover"
                  />
                )}
                <div className="flex items-start justify-between">
                  <div>
                    <h4 className="font-bold text-emerald-900 dark:text-emerald-300">{g.name}</h4>
                    <p className="text-xs text-slate-500">
                      السورة: {g.surah} | الطلاب: {g.enrolled_count ?? 0} / {g.max_students} | السعر: {g.price} ج.م
                    </p>
                  </div>
                  <StatusBadge status={g.status} />
                </div>
                <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setAnnounceGroup(g)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
                  >
                    <Bell className="w-3.5 h-3.5" />
                    <span>إرسال تنبيه سريع</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteGroup(g.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. Lectures & PDF Upload */}
      {activeTab === "lectures" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateLecture} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">رفع محاضرة فيديو أو ملف PDF (مباشر إلى R2)</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold mb-1">الحلقة</label>
                <select
                  value={lecGroupId}
                  onChange={(e) => setLecGroupId(e.target.value)}
                  className={inputCls}
                  required
                >
                  <option value="">اختر الحلقة</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>{g.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">عنوان المحاضرة</label>
                <input
                  type="text"
                  required
                  value={lecTitle}
                  onChange={(e) => setLecTitle(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">موعد النشر المجدول (اختياري)</label>
                <input
                  type="datetime-local"
                  value={lecScheduledAt}
                  onChange={(e) => setLecScheduledAt(e.target.value)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">الحالة</label>
                <select
                  value={lecStatus}
                  onChange={(e) => setLecStatus(e.target.value as "draft" | "published")}
                  className={inputCls}
                >
                  <option value="published">منشور</option>
                  <option value="draft">مسودة</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ملف الفيديو (MP4)</label>
                <input
                  type="file"
                  accept="video/mp4,video/*"
                  onChange={(e) => setLecVideoFile(e.target.files?.[0] ?? null)}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">ملف PDF (اختياري)</label>
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setLecPdfFile(e.target.files?.[0] ?? null)}
                  className={inputCls}
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={uploadingLec}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              <Upload className="w-4 h-4" />
              <span>{uploadingLec ? "جاري الرفع..." : "رفع ونشر المحاضرة"}</span>
            </button>
          </form>

          <div className="space-y-3">
            {lectures.map((lec) => (
              <div key={lec.id} className={cardCls + " flex flex-wrap items-center justify-between gap-3"}>
                <div>
                  <h4 className="font-bold text-sm">{lec.title}</h4>
                  <p className="text-xs text-slate-500">
                    فيديو: {lec.has_video ? "نعم" : "لا"} | PDF: {lec.has_pdf ? "نعم" : "لا"}
                    {lec.scheduled_at ? ` | مجدولة: ${new Date(lec.scheduled_at).toLocaleString("ar-EG")}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={lec.status} />
                  <button
                    type="button"
                    onClick={() => handlePublishLecture(lec)}
                    className="px-3 py-1 rounded-lg border border-emerald-700 text-emerald-800 dark:text-emerald-300 text-xs font-semibold"
                  >
                    {lec.status === "published" ? "تحويل لمسودة" : "نشر الآن"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteLecture(lec.id)}
                    className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold"
                  >
                    حذف
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. Recitation Review */}
      {activeTab === "recitations" && (
        <div className="space-y-4">
          {recitations.length === 0 ? (
            <div className={cardCls + " text-sm text-slate-500"}>لا توجد تلاوات مرسلة.</div>
          ) : (
            recitations.map((r) => (
              <div key={r.id} className={cardCls + " space-y-3"}>
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm">الطالب: {r.student_name}</h4>
                  <span className="text-xs text-slate-500">
                    {new Date(r.created_at).toLocaleDateString("ar-EG")}
                  </span>
                </div>
                <audio controls src={r.student_audio.url} className="w-full h-9" />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                  <input
                    type="text"
                    placeholder="ملاحظات نصية للطالب"
                    value={replyText[r.id] ?? r.teacher_reply_text ?? ""}
                    onChange={(e) =>
                      setReplyText((p) => ({ ...p, [r.id]: e.target.value }))
                    }
                    className={inputCls}
                  />
                  <input
                    type="number"
                    min={1}
                    max={10}
                    placeholder="التقييم (1-10)"
                    value={replyRating[r.id] ?? r.rating ?? 10}
                    onChange={(e) =>
                      setReplyRating((p) => ({ ...p, [r.id]: Number(e.target.value) }))
                    }
                    className={inputCls}
                  />
                  <input
                    type="file"
                    accept="audio/*"
                    onChange={(e) =>
                      setReplyAudioFile((p) => ({ ...p, [r.id]: e.target.files?.[0] ?? null }))
                    }
                    className={inputCls}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleReplyRecitation(r.id)}
                  className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
                >
                  حفظ الرد والتقييم
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. Exam Builder & Manual Grading */}
      {activeTab === "exams" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateExam} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إنشاء اختبار جديد</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={exGroupId}
                onChange={(e) => setExGroupId(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">اختر الحلقة</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="عنوان الاختبار"
                value={exTitle}
                onChange={(e) => setExTitle(e.target.value)}
                className={inputCls}
              />
              <input
                type="datetime-local"
                value={exScheduledAt}
                onChange={(e) => setExScheduledAt(e.target.value)}
                className={inputCls}
              />
            </div>

            <div className="space-y-3">
              {exQuestions.map((q, idx) => (
                <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                  <div className="flex flex-wrap gap-2 items-center justify-between">
                    <span className="text-xs font-bold">سؤال {idx + 1}</span>
                    <div className="flex gap-2">
                      <select
                        value={q.type}
                        onChange={(e) => {
                          const t = e.target.value as "mcq" | "essay" | "audio";
                          setExQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx
                                ? t === "mcq"
                                  ? {
                                      id: item.id,
                                      type: "mcq",
                                      prompt: item.prompt,
                                      options: ["", ""],
                                      correctOptionIndex: 0,
                                      points: item.points,
                                    }
                                  : {
                                      id: item.id,
                                      type: t,
                                      prompt: item.prompt,
                                      points: item.points,
                                    }
                                : item,
                            ),
                          );
                        }}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                      >
                        <option value="mcq">اختيار من متعدد</option>
                        <option value="essay">مقالي</option>
                        <option value="audio">تسميع صوتي</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        value={q.points}
                        onChange={(e) =>
                          setExQuestions((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, points: Number(e.target.value) } : item,
                            ),
                          )
                        }
                        className="w-20 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 py-1 text-xs"
                        placeholder="الدرجة"
                      />
                    </div>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="نص السؤال"
                    value={q.prompt}
                    onChange={(e) =>
                      setExQuestions((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, prompt: e.target.value } : item,
                        ),
                      )
                    }
                    className={inputCls}
                  />
                  {q.type === "mcq" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <input
                            type="radio"
                            name={`correct-${q.id}`}
                            checked={q.correctOptionIndex === optIdx}
                            onChange={() =>
                              setExQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx && item.type === "mcq"
                                    ? { ...item, correctOptionIndex: optIdx }
                                    : item,
                                ),
                              )
                            }
                          />
                          <input
                            type="text"
                            required
                            placeholder={`خيار ${optIdx + 1}`}
                            value={opt}
                            onChange={(e) =>
                              setExQuestions((prev) =>
                                prev.map((item, i) =>
                                  i === idx && item.type === "mcq"
                                    ? {
                                        ...item,
                                        options: item.options.map((o, oi) =>
                                          oi === optIdx ? e.target.value : o,
                                        ),
                                      }
                                    : item,
                                ),
                              )
                            }
                            className={inputCls}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setExQuestions((prev) => [
                    ...prev,
                    {
                      id: `q-${prev.length + 1}`,
                      type: "mcq",
                      prompt: "",
                      options: ["", ""],
                      correctOptionIndex: 0,
                      points: 10,
                    },
                  ])
                }
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                + إضافة سؤال آخر
              </button>
            </div>

            <button
              type="submit"
              className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
            >
              حفظ ونشر الاختبار
            </button>
          </form>

          <div className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">تصحيح إجابات الطلاب ({exams.length} اختبار)</h3>
            {submissions.length === 0 ? (
              <p className="text-sm text-slate-500">لا توجد تسليمات حتى الآن.</p>
            ) : (
              submissions.map((sub) => (
                <div key={sub.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sm">
                        {sub.student_name} — {sub.exam_title}
                      </h4>
                      <p className="text-xs text-slate-500">
                        الدرجة التلقائية: {sub.auto_score ?? 0} | اليدوية: {sub.manual_score ?? "—"}
                      </p>
                    </div>
                    <span className="text-sm font-bold text-emerald-700">
                      الإجمالي: {sub.total_score}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {sub.answers.map((a, i) => (
                      <div key={i} className="text-xs bg-slate-50 dark:bg-slate-800 p-2.5 rounded-lg">
                        {a.essayText && <p>إجابة مقالية: {a.essayText}</p>}
                        {a.audio_url && (
                          <audio controls src={a.audio_url.url} className="w-full h-8 mt-1" />
                        )}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="number"
                      min={0}
                      placeholder="الدرجة اليدوية"
                      value={gradeScores[sub.id] ?? sub.manual_score ?? 0}
                      onChange={(e) =>
                        setGradeScores((p) => ({ ...p, [sub.id]: Number(e.target.value) }))
                      }
                      className={inputCls}
                    />
                    <input
                      type="text"
                      placeholder="ملاحظات المعلم"
                      value={gradeNotes[sub.id] ?? sub.teacher_notes ?? ""}
                      onChange={(e) =>
                        setGradeNotes((p) => ({ ...p, [sub.id]: e.target.value }))
                      }
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={() => handleGradeSubmission(sub.id)}
                      className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
                    >
                      اعتماد الدرجة
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 5. Daily Attendance, Private Notes & Progress */}
      {activeTab === "attendance" && (
        <div className="space-y-6">
          <form onSubmit={handleLogAttendance} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">تسجيل الحضور اليومي والملاحظات السرية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={attGroupId}
                onChange={(e) => setAttGroupId(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">اختر الحلقة</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="معرف الطالب (Student ID)"
                value={attStudentId}
                onChange={(e) => setAttStudentId(e.target.value)}
                className={inputCls}
                dir="ltr"
              />
              <input
                type="date"
                required
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className={inputCls}
              />
              <select
                value={attStatus}
                onChange={(e) => setAttStatus(e.target.value as AttendanceStatus)}
                className={inputCls}
              >
                <option value="present">حاضر</option>
                <option value="absent">غائب</option>
                <option value="excused">بعذر</option>
                <option value="late">متأخر</option>
              </select>
              <input
                type="text"
                placeholder="مقدار الحفظ الجديد"
                value={attMem}
                onChange={(e) => setAttMem(e.target.value)}
                className={inputCls}
              />
              <input
                type="text"
                placeholder="مقدار المراجعة"
                value={attRev}
                onChange={(e) => setAttRev(e.target.value)}
                className={inputCls}
              />
              <input
                type="number"
                min={1}
                max={10}
                placeholder="التقييم (1-10)"
                value={attRating}
                onChange={(e) => setAttRating(Number(e.target.value))}
                className={inputCls}
              />
              <input
                type="text"
                placeholder="ملاحظات سرية (لا تظهر للطالب)"
                value={attPrivateNotes}
                onChange={(e) => setAttPrivateNotes(e.target.value)}
                className={inputCls + " sm:col-span-2"}
              />
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
              >
                حفظ سجل الحضور
              </button>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={progressPct}
                  onChange={(e) => setProgressPct(Number(e.target.value))}
                  className="w-24 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
                  placeholder="%"
                />
                <button
                  type="button"
                  onClick={handleUpdateProgress}
                  className="px-3 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
                >
                  تحديث مصحف الإنجاز %
                </button>
              </div>
            </div>
          </form>

          <div className={cardCls}>
            <h3 className="text-base font-bold mb-3">سجلات الحضور الأخيرة</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm text-right">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <th className="py-2 px-2">الطالب</th>
                    <th className="py-2 px-2">التاريخ</th>
                    <th className="py-2 px-2">الحالة</th>
                    <th className="py-2 px-2">الحفظ</th>
                    <th className="py-2 px-2">ملاحظات سرية</th>
                  </tr>
                </thead>
                <tbody>
                  {attendance.map((a) => (
                    <tr key={a.id} className="border-b border-slate-100 dark:border-slate-800/60">
                      <td className="py-2 px-2 font-semibold">{a.student_name}</td>
                      <td className="py-2 px-2">{a.date}</td>
                      <td className="py-2 px-2"><StatusBadge status={a.status} /></td>
                      <td className="py-2 px-2">{a.memorization_amount ?? "—"}</td>
                      <td className="py-2 px-2 text-amber-700 dark:text-amber-400">
                        {a.private_notes ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. Certificates */}
      {activeTab === "certificates" && (
        <div className="space-y-6">
          <form onSubmit={handleIssueCertificate} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إصدار ورفع شهادة PDF</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={certGroupId}
                onChange={(e) => setCertGroupId(e.target.value)}
                className={inputCls}
                required
              >
                <option value="">اختر الحلقة</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>{g.name}</option>
                ))}
              </select>
              <input
                type="text"
                required
                placeholder="معرف الطالب (Student ID)"
                value={certStudentId}
                onChange={(e) => setCertStudentId(e.target.value)}
                className={inputCls}
                dir="ltr"
              />
              <input
                type="text"
                required
                placeholder="السورة أو الجزء المتم"
                value={certSurah}
                onChange={(e) => setCertSurah(e.target.value)}
                className={inputCls}
              />
              <input
                type="file"
                accept="application/pdf"
                required
                onChange={(e) => setCertFile(e.target.files?.[0] ?? null)}
                className={inputCls}
              />
            </div>
            <button
              type="submit"
              disabled={uploadingCert}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
            >
              {uploadingCert ? "جاري الرفع والإصدار..." : "إصدار الشهادة"}
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {certificates.map((c) => (
              <div key={c.id} className={cardCls + " flex items-center justify-between"}>
                <div>
                  <h4 className="font-bold text-sm">{c.student_name} — {c.surah_or_juz}</h4>
                  <p className="text-xs text-slate-500">{c.group_name}</p>
                </div>
                <a
                  href={c.download.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
                >
                  عرض PDF
                </a>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Announcement Modal */}
      <Modal
        open={Boolean(announceGroup)}
        onClose={() => setAnnounceGroup(null)}
        title={`إرسال تنبيه لطلاب: ${announceGroup?.name ?? ""}`}
      >
        <form onSubmit={handleSendAnnouncement} className="space-y-4">
          <input
            type="text"
            required
            placeholder="عنوان التنبيه"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            className={inputCls}
          />
          <textarea
            required
            rows={3}
            placeholder="نص الرسالة..."
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            className={inputCls}
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-amber-600 text-white text-sm font-semibold"
          >
            إرسال عبر الإشعارات الفورية
          </button>
        </form>
      </Modal>
    </DashboardShell>
  );
}
