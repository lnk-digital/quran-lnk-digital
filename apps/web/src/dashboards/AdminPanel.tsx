import {
  BarChart3,
  Calendar,
  CreditCard,
  Download,
  FileSpreadsheet,
  HelpCircle,
  RefreshCw,
  ScrollText,
  Settings,
  Shield,
  TicketPercent,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { DashboardShell, type DashboardTab } from "@/components/DashboardShell";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/context/AuthContext";
import {
  EventsManagementPanel,
  PaymentsReviewPanel,
  StudentsDevicesPanel,
  TicketsSupportPanel,
  TransfersScreeningPanel,
} from "@/dashboards/OperationsTabs";
import { api, ApiError, downloadAuthenticatedCsv } from "@/lib/api";
import type {
  AuditLogItem,
  AuthUser,
  CouponItem,
  EventItem,
  FinanceSummary,
  PaymentItem,
  PayoutType,
  SupervisorAdminItem,
  SupervisorPermissions,
  SystemSettings,
  TeacherAdminItem,
  TicketItem,
  TransferItem,
} from "@/types/api";

const PERMISSION_LABELS: Array<{ key: keyof SupervisorPermissions; label: string }> = [
  { key: "can_manage_payments", label: "إدارة المدفوعات" },
  { key: "can_manage_students", label: "إدارة الطلاب والنقل" },
  { key: "can_reset_devices", label: "فك ارتباط الأجهزة" },
  { key: "can_manage_tickets", label: "تذاكر الدعم" },
  { key: "can_manage_content", label: "إدارة المحتوى والفعاليات" },
];

export function AdminPanel() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState("finance");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Operational data
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);

  // Admin-specific data
  const [teachers, setTeachers] = useState<TeacherAdminItem[]>([]);
  const [supervisors, setSupervisors] = useState<SupervisorAdminItem[]>([]);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [coupons, setCoupons] = useState<CouponItem[]>([]);
  const [settings, setSettings] = useState<SystemSettings>({
    audio_retention_days: 90,
    predefined_rejection_reasons: [],
    canned_responses: [],
  });
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  // Teacher payout edit state
  const [payoutEdit, setPayoutEdit] = useState<
    Record<string, { type: PayoutType; value: number }>
  >({});

  // Create supervisor form
  const [supName, setSupName] = useState("");
  const [supEmail, setSupEmail] = useState("");
  const [supPassword, setSupPassword] = useState("");
  const [supPhone, setSupPhone] = useState("");
  const [supGender, setSupGender] = useState<"male" | "female">("male");
  const [supPerms, setSupPerms] = useState<SupervisorPermissions>({
    can_manage_payments: true,
    can_manage_students: true,
    can_reset_devices: false,
    can_manage_tickets: true,
    can_manage_content: false,
  });

  // Coupon form
  const [cpCode, setCpCode] = useState("");
  const [cpType, setCpType] = useState<"discount" | "free_scholarship">("discount");
  const [cpValue, setCpValue] = useState(50);
  const [cpMaxUses, setCpMaxUses] = useState(20);

  // Settings form helpers
  const [retentionDays, setRetentionDays] = useState(90);
  const [reasonsText, setReasonsText] = useState("");
  const [cannedTitle, setCannedTitle] = useState("");
  const [cannedBody, setCannedBody] = useState("");

  const onNotify = (type: "success" | "error", text: string) =>
    setBanner({ type, text });

  const loadAll = useCallback(async () => {
    try {
      const [
        payRes,
        tickRes,
        transRes,
        stuRes,
        evRes,
        tcRes,
        supRes,
        finRes,
        cpRes,
        setRes,
        audRes,
      ] = await Promise.all([
        api.get<{ payments: PaymentItem[] }>("/api/admin/payments"),
        api.get<{ tickets: TicketItem[] }>("/api/tickets"),
        api.get<{ transfers: TransferItem[] }>("/api/transfers"),
        api.get<{ users: AuthUser[] }>("/api/admin/users?role=student"),
        api.get<{ events: EventItem[] }>("/api/events"),
        api.get<{ teachers: TeacherAdminItem[] }>("/api/admin/teachers"),
        api.get<{ supervisors: SupervisorAdminItem[] }>("/api/admin/supervisors"),
        api.get<FinanceSummary>("/api/admin/finance/summary"),
        api.get<{ coupons: CouponItem[] }>("/api/admin/coupons"),
        api.get<{ settings: SystemSettings }>("/api/admin/settings"),
        api.get<{ audit_logs: AuditLogItem[] }>("/api/admin/audit-logs?limit=50"),
      ]);

      setPayments(payRes.payments);
      setTickets(tickRes.tickets);
      setTransfers(transRes.transfers);
      setStudents(stuRes.users);
      setEvents(evRes.events);
      setTeachers(tcRes.teachers);
      setSupervisors(supRes.supervisors);
      setFinance(finRes);
      setCoupons(cpRes.coupons);
      setSettings(setRes.settings);
      setRetentionDays(setRes.settings.audio_retention_days);
      setReasonsText(setRes.settings.predefined_rejection_reasons.join("\n"));
      setAuditLogs(audRes.audit_logs);
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تحميل بيانات الإدارة");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSearchStudents = async (q: string) => {
    try {
      const res = await api.get<{ users: AuthUser[] }>(
        `/api/admin/users?role=student${q ? `&search=${encodeURIComponent(q)}` : ""}`,
      );
      setStudents(res.users);
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر البحث");
    }
  };

  const handleTeacherStatus = async (id: string, status: "active" | "suspended") => {
    try {
      await api.patch(`/api/admin/teachers/${id}/status`, { status });
      onNotify("success", status === "active" ? "تم اعتماد حساب المعلم." : "تم إيقاف المعلم.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تحديث حالة المعلم");
    }
  };

  const handleTeacherPayout = async (teacher: TeacherAdminItem) => {
    const edit = payoutEdit[teacher.id] ?? {
      type: teacher.profile?.payout_type ?? "percentage",
      value: teacher.profile?.payout_value ?? 0,
    };
    try {
      await api.patch(`/api/admin/teachers/${teacher.id}/payout`, {
        payout_type: edit.type,
        payout_value: Number(edit.value),
      });
      onNotify("success", "تم تحديث نظام مستحقات المعلم.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تحديث المستحقات");
    }
  };

  const handleCreateSupervisor = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/admin/supervisors", {
        name: supName,
        email: supEmail,
        password: supPassword,
        phone: supPhone,
        gender: supGender,
        permissions: supPerms,
      });
      setSupName("");
      setSupEmail("");
      setSupPassword("");
      setSupPhone("");
      onNotify("success", "تم إنشاء حساب المشرف وصلاحياته.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إنشاء المشرف");
    }
  };

  const handleToggleSupervisorPerm = async (
    sup: SupervisorAdminItem,
    key: keyof SupervisorPermissions,
  ) => {
    const nextPerms: SupervisorPermissions = {
      ...sup.permissions,
      [key]: !sup.permissions[key],
    };
    try {
      await api.put(`/api/admin/supervisors/${sup.id}/permissions`, nextPerms);
      onNotify("success", "تم تحديث صلاحيات المشرف.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تحديث الصلاحيات");
    }
  };

  const handleDeleteSupervisor = async (id: string) => {
    try {
      await api.delete(`/api/admin/supervisors/${id}`);
      onNotify("success", "تم حذف المشرف.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر حذف المشرف");
    }
  };

  const handleCreateCoupon = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/admin/coupons", {
        code: cpCode,
        discount_type: cpType,
        value: cpType === "free_scholarship" ? 0 : Number(cpValue),
        max_uses: Number(cpMaxUses),
      });
      setCpCode("");
      onNotify("success", "تم إنشاء الكوبون بنجاح.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إنشاء الكوبون");
    }
  };

  const handleDeleteCoupon = async (id: string) => {
    try {
      await api.delete(`/api/admin/coupons/${id}`);
      onNotify("success", "تم حذف الكوبون.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر حذف الكوبون");
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const reasons = reasonsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      await api.put("/api/admin/settings", {
        audio_retention_days: Number(retentionDays),
        predefined_rejection_reasons: reasons,
        canned_responses: settings.canned_responses,
      });
      onNotify("success", "تم حفظ إعدادات النظام.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر حفظ الإعدادات");
    }
  };

  const handleAddCannedResponse = async () => {
    if (!cannedTitle.trim() || !cannedBody.trim()) return;
    const nextList = [
      ...settings.canned_responses,
      { id: crypto.randomUUID(), title: cannedTitle.trim(), body: cannedBody.trim() },
    ];
    try {
      await api.put("/api/admin/settings", { canned_responses: nextList });
      setCannedTitle("");
      setCannedBody("");
      onNotify("success", "تمت إضافة الرد الجاهز.");
      await loadAll();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إضافة الرد الجاهز");
    }
  };

  const handleExportCsv = async (path: string, filename: string) => {
    try {
      await downloadAuthenticatedCsv(path, filename);
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تصدير الملف");
    }
  };

  const tabs: DashboardTab[] = [
    { id: "finance", label: "المالية والتصدير", icon: BarChart3 },
    { id: "payments", label: "المدفوعات", icon: CreditCard, badge: payments.filter((p) => p.status === "pending").length },
    { id: "teachers", label: "المعلمون والرواتب", icon: UserCheck, badge: teachers.filter((t) => t.status === "pending").length },
    { id: "supervisors", label: "المشرفون والصلاحيات", icon: Shield },
    { id: "students", label: "الطلاب والأجهزة", icon: Users },
    { id: "transfers", label: "طلبات النقل", icon: RefreshCw, badge: transfers.filter((t) => t.status === "pending").length },
    { id: "tickets", label: "تذاكر الدعم", icon: HelpCircle, badge: tickets.filter((t) => t.status === "open").length },
    { id: "coupons", label: "الكوبونات والمنح", icon: TicketPercent },
    { id: "events", label: "الفعاليات", icon: Calendar },
    { id: "settings", label: "إعدادات النظام", icon: Settings },
    { id: "audit", label: "سجل التدقيق", icon: ScrollText },
  ];

  const cardCls =
    "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
  const inputCls =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700";

  return (
    <DashboardShell
      title={`لوحة الإدارة العليا — ${user?.name ?? ""}`}
      subtitle="التحكم الكامل في المالية، المعلمين، المشرفين، الطلاب، والإعدادات"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
    >
      {/* 1. Finance & CSV Export */}
      {activeTab === "finance" && (
        <div className="space-y-6">
          {finance && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className={cardCls}>
                <p className="text-xs text-slate-500">إجمالي الإيرادات</p>
                <p className="text-2xl font-bold text-emerald-800 dark:text-emerald-300 mt-1">
                  {finance.total_revenue} ج.م
                </p>
              </div>
              <div className={cardCls}>
                <p className="text-xs text-slate-500">مستحقات المعلمين</p>
                <p className="text-2xl font-bold text-amber-600 mt-1">
                  {finance.total_teacher_payouts} ج.م
                </p>
              </div>
              <div className={cardCls}>
                <p className="text-xs text-slate-500">صافي الربح</p>
                <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                  {finance.net_revenue} ج.م
                </p>
              </div>
              <div className={cardCls}>
                <p className="text-xs text-slate-500">المدفوعات المقبولة</p>
                <p className="text-2xl font-bold mt-1">{finance.approved_payments_count}</p>
              </div>
            </div>
          )}

          <div className={cardCls + " flex flex-wrap items-center justify-between gap-3"}>
            <div>
              <h3 className="text-base font-bold">تصدير التقارير (Arabic UTF-8 BOM CSV لبرنامج Excel)</h3>
              <p className="text-xs text-slate-500">تحميل بيانات الطلاب والمدفوعات بصيغة متوافقة تماماً مع Excel</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => handleExportCsv("/api/admin/export/students", "students-export.csv")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>تصدير الطلاب CSV</span>
              </button>
              <button
                type="button"
                onClick={() => handleExportCsv("/api/admin/export/payments", "payments-export.csv")}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
              >
                <Download className="w-4 h-4" />
                <span>تصدير المدفوعات CSV</span>
              </button>
            </div>
          </div>

          {finance && finance.teachers.length > 0 && (
            <div className={cardCls}>
              <h3 className="text-base font-bold mb-3">ملخص مستحقات المعلمين</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs sm:text-sm text-right">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 px-2">المعلم</th>
                      <th className="py-2 px-2">الحلقات النشطة</th>
                      <th className="py-2 px-2">الطلاب النشطون</th>
                      <th className="py-2 px-2">إجمالي الدخل</th>
                      <th className="py-2 px-2">المستحق المحسوب</th>
                    </tr>
                  </thead>
                  <tbody>
                    {finance.teachers.map((t) => (
                      <tr key={t.teacher_id} className="border-b border-slate-100 dark:border-slate-800/60">
                        <td className="py-2 px-2 font-semibold">{t.name}</td>
                        <td className="py-2 px-2">{t.active_groups_count}</td>
                        <td className="py-2 px-2">{t.active_students_count}</td>
                        <td className="py-2 px-2">{t.gross_revenue} ج.م</td>
                        <td className="py-2 px-2 font-bold text-amber-600">{t.calculated_payout} ج.م</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Operational Tabs */}
      {activeTab === "payments" && (
        <PaymentsReviewPanel
          payments={payments}
          rejectionReasons={settings.predefined_rejection_reasons}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {activeTab === "tickets" && (
        <TicketsSupportPanel
          tickets={tickets}
          cannedResponses={settings.canned_responses}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {activeTab === "transfers" && (
        <TransfersScreeningPanel
          transfers={transfers}
          isAdmin={true}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {activeTab === "students" && (
        <StudentsDevicesPanel
          users={students}
          canResetDevices={true}
          onSearch={handleSearchStudents}
          onReload={loadAll}
          onNotify={onNotify}
        />
      )}

      {activeTab === "events" && (
        <EventsManagementPanel events={events} onReload={loadAll} onNotify={onNotify} />
      )}

      {/* 3. Teachers Approval & Payout Config */}
      {activeTab === "teachers" && (
        <div className="space-y-4">
          {teachers.map((t) => {
            const edit = payoutEdit[t.id] ?? {
              type: t.profile?.payout_type ?? "percentage",
              value: t.profile?.payout_value ?? 0,
            };
            return (
              <div key={t.id} className={cardCls + " space-y-3"}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-base">{t.name}</h4>
                    <p className="text-xs text-slate-500" dir="ltr">{t.email} | {t.phone}</p>
                    {t.profile && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {t.profile.job} — {t.profile.memorization_details}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={t.status} />
                    {t.status !== "active" && (
                      <button
                        type="button"
                        onClick={() => handleTeacherStatus(t.id, "active")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                      >
                        اعتماد وتفعيل
                      </button>
                    )}
                    {t.status === "active" && (
                      <button
                        type="button"
                        onClick={() => handleTeacherStatus(t.id, "suspended")}
                        className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                      >
                        إيقاف
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-semibold">نظام المستحقات:</span>
                  <select
                    value={edit.type}
                    onChange={(e) =>
                      setPayoutEdit((p) => ({
                        ...p,
                        [t.id]: { ...edit, type: e.target.value as PayoutType },
                      }))
                    }
                    className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
                  >
                    <option value="percentage">نسبة مئوية %</option>
                    <option value="fixed_per_student">مبلغ ثابت لكل طالب</option>
                    <option value="fixed_per_group">مبلغ ثابت لكل حلقة</option>
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={edit.value}
                    onChange={(e) =>
                      setPayoutEdit((p) => ({
                        ...p,
                        [t.id]: { ...edit, value: Number(e.target.value) },
                      }))
                    }
                    className="w-24 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleTeacherPayout(t)}
                    className="px-3 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                  >
                    حفظ المستحقات
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 4. Supervisors & Permission Matrix */}
      {activeTab === "supervisors" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateSupervisor} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إضافة مشرف جديد</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input type="text" required placeholder="الاسم" value={supName} onChange={(e) => setSupName(e.target.value)} className={inputCls} />
              <input type="email" required placeholder="البريد" value={supEmail} onChange={(e) => setSupEmail(e.target.value)} className={inputCls} dir="ltr" />
              <input type="password" required minLength={8} placeholder="كلمة المرور" value={supPassword} onChange={(e) => setSupPassword(e.target.value)} className={inputCls} dir="ltr" />
              <input type="tel" required placeholder="الهاتف" value={supPhone} onChange={(e) => setSupPhone(e.target.value)} className={inputCls} dir="ltr" />
              <select value={supGender} onChange={(e) => setSupGender(e.target.value as "male" | "female")} className={inputCls}>
                <option value="male">ذكر</option>
                <option value="female">أنثى</option>
              </select>
            </div>
            <div className="flex flex-wrap gap-3">
              {PERMISSION_LABELS.map((pl) => (
                <label key={pl.key} className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={supPerms[pl.key]}
                    onChange={() => setSupPerms((p) => ({ ...p, [pl.key]: !p[pl.key] }))}
                  />
                  <span>{pl.label}</span>
                </label>
              ))}
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold">
              إنشاء المشرف
            </button>
          </form>

          <div className={cardCls + " overflow-x-auto"}>
            <h3 className="text-base font-bold mb-3">مصفوفة صلاحيات المشرفين</h3>
            <table className="w-full text-xs text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2">المشرف</th>
                  {PERMISSION_LABELS.map((pl) => (
                    <th key={pl.key} className="py-2 px-2 text-center">{pl.label}</th>
                  ))}
                  <th className="py-2 px-2">حذف</th>
                </tr>
              </thead>
              <tbody>
                {supervisors.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 px-2 font-semibold">{s.name}</td>
                    {PERMISSION_LABELS.map((pl) => (
                      <td key={pl.key} className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          checked={s.permissions[pl.key]}
                          onChange={() => handleToggleSupervisorPerm(s, pl.key)}
                        />
                      </td>
                    ))}
                    <td className="py-2 px-2">
                      <button
                        type="button"
                        onClick={() => handleDeleteSupervisor(s.id)}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. Coupons & Scholarships */}
      {activeTab === "coupons" && (
        <div className="space-y-6">
          <form onSubmit={handleCreateCoupon} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إنشاء كوبون خصم أو منحة مجانية</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input type="text" required placeholder="الكود (مثل RAMADAN25)" value={cpCode} onChange={(e) => setCpCode(e.target.value)} className={inputCls} dir="ltr" />
              <select value={cpType} onChange={(e) => setCpType(e.target.value as "discount" | "free_scholarship")} className={inputCls}>
                <option value="discount">خصم مبلغ</option>
                <option value="free_scholarship">منحة مجانية 100%</option>
              </select>
              <input type="number" min={0} disabled={cpType === "free_scholarship"} placeholder="قيمة الخصم" value={cpValue} onChange={(e) => setCpValue(Number(e.target.value))} className={inputCls} />
              <input type="number" min={1} placeholder="أقصى عدد استخدامات" value={cpMaxUses} onChange={(e) => setCpMaxUses(Number(e.target.value))} className={inputCls} />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold">
              حفظ الكوبون
            </button>
          </form>

          <div className={cardCls + " overflow-x-auto"}>
            <table className="w-full text-xs sm:text-sm text-right">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 px-2">الكود</th>
                  <th className="py-2 px-2">النوع</th>
                  <th className="py-2 px-2">القيمة</th>
                  <th className="py-2 px-2">الاستخدام</th>
                  <th className="py-2 px-2">حذف</th>
                </tr>
              </thead>
              <tbody>
                {coupons.map((cp) => (
                  <tr key={cp.id} className="border-b border-slate-100 dark:border-slate-800/60">
                    <td className="py-2 px-2 font-bold" dir="ltr">{cp.code}</td>
                    <td className="py-2 px-2">{cp.discount_type === "free_scholarship" ? "منحة مجانية" : "خصم"}</td>
                    <td className="py-2 px-2">{cp.value}</td>
                    <td className="py-2 px-2">{cp.used_count} / {cp.max_uses}</td>
                    <td className="py-2 px-2">
                      <button type="button" onClick={() => handleDeleteCoupon(cp.id)} className="text-rose-600">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 6. System Settings */}
      {activeTab === "settings" && (
        <div className="space-y-6">
          <form onSubmit={handleSaveSettings} className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">إعدادات النظام</h3>
            <div>
              <label className="block text-xs font-semibold mb-1">
                مدة الاحتفاظ بالتلاوات الصوتية (بالأيام — audio_retention_days)
              </label>
              <input
                type="number"
                min={1}
                max={3650}
                value={retentionDays}
                onChange={(e) => setRetentionDays(Number(e.target.value))}
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                أسباب رفض المدفوعات الجاهزة (سطر لكل سبب)
              </label>
              <textarea
                rows={4}
                value={reasonsText}
                onChange={(e) => setReasonsText(e.target.value)}
                className={inputCls}
              />
            </div>
            <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold">
              حفظ الإعدادات
            </button>
          </form>

          <div className={cardCls + " space-y-4"}>
            <h3 className="text-base font-bold">الردود الجاهزة لتذاكر الدعم</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="عنوان الرد"
                value={cannedTitle}
                onChange={(e) => setCannedTitle(e.target.value)}
                className={inputCls}
              />
              <input
                type="text"
                placeholder="نص الرد"
                value={cannedBody}
                onChange={(e) => setCannedBody(e.target.value)}
                className={inputCls}
              />
            </div>
            <button
              type="button"
              onClick={handleAddCannedResponse}
              className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
            >
              إضافة رد جاهز
            </button>
            <div className="space-y-2">
              {settings.canned_responses.map((cr) => (
                <div key={cr.id} className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 text-xs">
                  <p className="font-bold">{cr.title}</p>
                  <p className="text-slate-600 dark:text-slate-300">{cr.body}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 7. Audit Logs */}
      {activeTab === "audit" && (
        <div className={cardCls + " overflow-x-auto"}>
          <h3 className="text-base font-bold mb-3">سجل التدقيق والعمليات (Audit Logs)</h3>
          <table className="w-full text-xs text-right">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2">الوقت</th>
                <th className="py-2 px-2">المنفذ</th>
                <th className="py-2 px-2">العملية</th>
                <th className="py-2 px-2">التفاصيل</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.map((log) => (
                <tr key={log.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2 px-2 whitespace-nowrap">
                    {new Date(log.created_at).toLocaleString("ar-EG")}
                  </td>
                  <td className="py-2 px-2">{log.user_name ?? log.user_id ?? "النظام"}</td>
                  <td className="py-2 px-2 font-mono" dir="ltr">{log.action}</td>
                  <td className="py-2 px-2 font-mono text-[11px]" dir="ltr">
                    {log.details ? JSON.stringify(log.details) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </DashboardShell>
  );
}
