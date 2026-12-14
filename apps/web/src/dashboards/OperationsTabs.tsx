import {
  Calendar,
  Check,
  Eye,
  Hand,
  Search,
  Smartphone,
  Trash2,
  X,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { api, ApiError } from "@/lib/api";
import type {
  AuthUser,
  EventItem,
  PaymentItem,
  TicketItem,
  TransferItem,
} from "@/types/api";

const DEFAULT_REJECTION_REASONS = [
  "صورة الإيصال غير واضحة",
  "المبلغ المحول غير مطابق لقيمة الاشتراك",
  "رقم المحول منه غير مطابق",
  "الإيصال مكرر أو مستخدم مسبقاً",
];

const cardCls =
  "rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 shadow-sm";
const inputCls =
  "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 outline-none focus:border-emerald-700";

export function PaymentsReviewPanel({
  payments,
  rejectionReasons,
  onReload,
  onNotify,
}: {
  payments: PaymentItem[];
  rejectionReasons: string[];
  onReload: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<PaymentItem | null>(null);
  const [reason, setReason] = useState("");
  const reasonsList =
    rejectionReasons.length > 0 ? rejectionReasons : DEFAULT_REJECTION_REASONS;

  const handleApprove = async (id: string) => {
    try {
      await api.post(`/api/admin/payments/${id}/review`, { decision: "approve" });
      onNotify("success", "تم قبول الدفع وتفعيل اشتراك الطالب.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر قبول الدفع");
    }
  };

  const handleReject = async (e: FormEvent) => {
    e.preventDefault();
    if (!rejectTarget || !reason.trim()) return;
    try {
      await api.post(`/api/admin/payments/${rejectTarget.id}/review`, {
        decision: "reject",
        rejection_reason: reason.trim(),
      });
      setRejectTarget(null);
      setReason("");
      onNotify("success", "تم رفض الدفع وإبلاغ الطالب بالسبب.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر رفض الدفع");
    }
  };

  return (
    <div className={cardCls + " space-y-4"}>
      <h3 className="text-base font-bold">مراجعة إيصالات الدفع</h3>
      {payments.length === 0 ? (
        <p className="text-sm text-slate-500">لا توجد مدفوعات حالياً.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm text-right">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-2 px-2">المبلغ</th>
                <th className="py-2 px-2">الوسيلة</th>
                <th className="py-2 px-2">رقم المحول</th>
                <th className="py-2 px-2">الإيصال</th>
                <th className="py-2 px-2">الحالة</th>
                <th className="py-2 px-2">الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => (
                <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800/60">
                  <td className="py-2 px-2 font-bold">{p.amount} ج.م</td>
                  <td className="py-2 px-2">
                    {p.payment_method === "vodafone_cash" ? "فودافون كاش" : "إنستاباي"}
                  </td>
                  <td className="py-2 px-2" dir="ltr">{p.sender_phone}</td>
                  <td className="py-2 px-2">
                    {p.receipt_url ? (
                      <button
                        type="button"
                        onClick={() => setPreviewUrl(p.receipt_url ?? null)}
                        className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>معاينة</span>
                      </button>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2 px-2"><StatusBadge status={p.status} /></td>
                  <td className="py-2 px-2">
                    {p.status === "pending" ? (
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleApprove(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>قبول</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectTarget(p);
                            setReason(reasonsList[0] ?? "");
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>رفض</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-400">{p.rejection_reason ?? "تمت المراجعة"}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={Boolean(previewUrl)} onClose={() => setPreviewUrl(null)} title="معاينة إيصال الدفع" maxWidthClass="max-w-2xl">
        {previewUrl && (
          <div className="space-y-3 text-center">
            <img src={previewUrl} alt="إيصال الدفع" className="max-h-[65vh] mx-auto rounded-xl border border-slate-200" />
            <a href={previewUrl} target="_blank" rel="noreferrer" className="inline-block text-xs text-emerald-700 underline">
              فتح في نافذة جديدة
            </a>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(rejectTarget)} onClose={() => setRejectTarget(null)} title="رفض طلب الدفع">
        <form onSubmit={handleReject} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold mb-1">اختر سبباً جاهزاً</label>
            <select
              value={reasonsList.includes(reason) ? reason : ""}
              onChange={(e) => setReason(e.target.value)}
              className={inputCls}
            >
              <option value="">-- اختر أو اكتب سبباً مخصصاً --</option>
              {reasonsList.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">سبب الرفض</label>
            <textarea
              required
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className={inputCls}
            />
          </div>
          <button type="submit" className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold">
            تأكيد الرفض
          </button>
        </form>
      </Modal>
    </div>
  );
}

export function TicketsSupportPanel({
  tickets,
  cannedResponses,
  onReload,
  onNotify,
}: {
  tickets: TicketItem[];
  cannedResponses: Array<{ id: string; title: string; body: string }>;
  onReload: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}) {
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [selectedCanned, setSelectedCanned] = useState<Record<string, string>>({});

  const handleClaim = async (id: string) => {
    try {
      await api.post(`/api/tickets/${id}/claim`);
      onNotify("success", "تم استلام التذكرة.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر استلام التذكرة");
    }
  };

  const handleReply = async (id: string) => {
    const body = replyText[id]?.trim();
    const cannedId = selectedCanned[id]?.trim();
    if (!body && !cannedId) return;
    try {
      await api.post(`/api/tickets/${id}/reply`, {
        ...(body ? { body } : {}),
        ...(cannedId ? { canned_response_id: cannedId } : {}),
      });
      setReplyText((p) => ({ ...p, [id]: "" }));
      setSelectedCanned((p) => ({ ...p, [id]: "" }));
      onNotify("success", "تم إرسال الرد بنجاح.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إرسال الرد");
    }
  };

  const handleClose = async (id: string) => {
    try {
      await api.post(`/api/tickets/${id}/close`);
      onNotify("success", "تم إغلاق التذكرة.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إغلاق التذكرة");
    }
  };

  return (
    <div className="space-y-4">
      {tickets.length === 0 ? (
        <div className={cardCls + " text-sm text-slate-500"}>لا توجد تذاكر دعم.</div>
      ) : (
        tickets.map((t) => (
          <div key={t.id} className={cardCls + " space-y-3"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-sm">{t.title}</h4>
                <p className="text-xs text-slate-500">
                  المسؤول: {t.assigned_supervisor_id ? t.assigned_supervisor_id : "غير مستلمة"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={t.status} />
                {t.status !== "closed" && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleClaim(t.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                    >
                      <Hand className="w-3.5 h-3.5" />
                      <span>استلام</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleClose(t.id)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
                    >
                      إغلاق
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-2 max-h-52 overflow-y-auto">
              {t.messages.map((m) => (
                <div
                  key={m.id}
                  className={`p-2.5 rounded-xl text-xs ${
                    m.senderRole === "student"
                      ? "bg-slate-100 dark:bg-slate-800"
                      : "bg-emerald-50 dark:bg-emerald-950/40"
                  }`}
                >
                  <span className="font-bold block mb-0.5">{m.senderRole}</span>
                  <p>{m.body}</p>
                </div>
              ))}
            </div>

            {t.status !== "closed" && (
              <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                {cannedResponses.length > 0 && (
                  <select
                    value={selectedCanned[t.id] ?? ""}
                    onChange={(e) =>
                      setSelectedCanned((p) => ({ ...p, [t.id]: e.target.value }))
                    }
                    className={inputCls}
                  >
                    <option value="">اختر رداً جاهزاً (اختياري)...</option>
                    {cannedResponses.map((cr) => (
                      <option key={cr.id} value={cr.id}>{cr.title}</option>
                    ))}
                  </select>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="اكتب رداً..."
                    value={replyText[t.id] ?? ""}
                    onChange={(e) =>
                      setReplyText((p) => ({ ...p, [t.id]: e.target.value }))
                    }
                    className={inputCls}
                  />
                  <button
                    type="button"
                    onClick={() => handleReply(t.id)}
                    className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold shrink-0"
                  >
                    إرسال
                  </button>
                </div>
              </div>
            )}
          </div>
        ))
      )}
    </div>
  );
}

export function TransfersScreeningPanel({
  transfers,
  isAdmin,
  onReload,
  onNotify,
}: {
  transfers: TransferItem[];
  isAdmin: boolean;
  onReload: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}) {
  const handleSupervisorCheck = async (id: string, decision: "pass" | "reject") => {
    try {
      await api.post(`/api/transfers/${id}/supervisor-check`, { decision });
      onNotify("success", decision === "pass" ? "تم فحص السعة بنجاح." : "تم رفض طلب النقل.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تنفيذ الفحص");
    }
  };

  const handleAdminDecision = async (id: string, decision: "approve" | "reject") => {
    try {
      await api.post(`/api/transfers/${id}/admin-decision`, { decision });
      onNotify("success", decision === "approve" ? "تم اعتماد النقل وتحريك الطالب." : "تم رفض الطلب.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تنفيذ القرار");
    }
  };

  return (
    <div className={cardCls + " space-y-4"}>
      <h3 className="text-base font-bold">طلبات النقل بين الحلقات</h3>
      {transfers.length === 0 ? (
        <p className="text-sm text-slate-500">لا توجد طلبات نقل.</p>
      ) : (
        <div className="space-y-3">
          {transfers.map((t) => (
            <div
              key={t.id}
              className="rounded-xl border border-slate-200 dark:border-slate-700 p-4 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div>
                <p className="font-bold">الطالب: {t.student_id}</p>
                <p className="text-slate-500">
                  من {t.current_group_id} → إلى {t.target_group_id}
                </p>
                <p className="mt-1">
                  فحص المشرف: {t.supervisor_checked ? "تم التحقق" : "بانتظار الفحص"} | اعتماد المدير:{" "}
                  {t.admin_approved ? "معتمد" : "قيد الانتظار"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={t.status} />
                {t.status === "pending" && !t.supervisor_checked && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleSupervisorCheck(t.id, "pass")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white font-semibold"
                    >
                      تحقق السعة (موافقة مبدئية)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSupervisorCheck(t.id, "reject")}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      رفض
                    </button>
                  </>
                )}
                {isAdmin && t.status === "pending" && t.supervisor_checked && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleAdminDecision(t.id, "approve")}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-semibold"
                    >
                      اعتماد نهائي ونقل
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAdminDecision(t.id, "reject")}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
                    >
                      رفض نهائي
                    </button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function StudentsDevicesPanel({
  users,
  canResetDevices,
  onSearch,
  onReload,
  onNotify,
}: {
  users: AuthUser[];
  canResetDevices: boolean;
  onSearch: (q: string) => Promise<void>;
  onReload: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}) {
  const [query, setQuery] = useState("");

  const handleUnbindDevice = async (userId: string) => {
    try {
      await api.post(`/api/admin/users/${userId}/reset-device`);
      onNotify("success", "تم فك ارتباط الجهاز بنجاح (Reset Device).");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر فك ارتباط الجهاز");
    }
  };

  return (
    <div className={cardCls + " space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-bold">إدارة الطلاب وفك ارتباط الأجهزة</h3>
        <div className="flex gap-2">
          <input
            type="text"
            placeholder="بحث بالاسم أو البريد أو الهاتف..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs"
          />
          <button
            type="button"
            onClick={() => onSearch(query)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-800 text-white text-xs font-semibold"
          >
            <Search className="w-3.5 h-3.5" />
            <span>بحث</span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs sm:text-sm text-right">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-2 px-2">الاسم</th>
              <th className="py-2 px-2">البريد</th>
              <th className="py-2 px-2">الهاتف</th>
              <th className="py-2 px-2">الحالة</th>
              <th className="py-2 px-2">قفل الجهاز</th>
              <th className="py-2 px-2">إجراء</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className="border-b border-slate-100 dark:border-slate-800/60">
                <td className="py-2 px-2 font-semibold">{u.name}</td>
                <td className="py-2 px-2" dir="ltr">{u.email}</td>
                <td className="py-2 px-2" dir="ltr">{u.phone}</td>
                <td className="py-2 px-2"><StatusBadge status={u.status} /></td>
                <td className="py-2 px-2">
                  {u.has_device_lock ? "مقفل بجهاز" : "غير مقفل"}
                </td>
                <td className="py-2 px-2">
                  {canResetDevices && u.role === "student" && (
                    <button
                      type="button"
                      onClick={() => handleUnbindDevice(u.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>فك ارتباط الجهاز</span>
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function EventsManagementPanel({
  events,
  onReload,
  onNotify,
}: {
  events: EventItem[];
  onReload: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [desc, setDesc] = useState("");
  const [date, setDate] = useState("");

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.post("/api/events", {
        title,
        description: desc || null,
        event_date: new Date(date).toISOString(),
      });
      setTitle("");
      setDesc("");
      setDate("");
      onNotify("success", "تمت إضافة الفعالية.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر إضافة الفعالية");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.delete(`/api/events/${id}`);
      onNotify("success", "تم حذف الفعالية.");
      await onReload();
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر حذف الفعالية");
    }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={handleCreate} className={cardCls + " space-y-3"}>
        <div className="flex items-center gap-2 font-bold text-base">
          <Calendar className="w-4 h-4 text-emerald-700" />
          <span>إضافة فعالية أو مسابقة جديدة</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            placeholder="عنوان الفعالية"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputCls}
          />
          <input
            type="datetime-local"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className={inputCls}
          />
        </div>
        <textarea
          rows={2}
          placeholder="تفاصيل الفعالية..."
          value={desc}
          onChange={(e) => setDesc(e.target.value)}
          className={inputCls}
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-xs font-semibold">
          نشر الفعالية
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {events.map((ev) => (
          <div key={ev.id} className={cardCls + " flex items-start justify-between gap-3"}>
            <div>
              <h4 className="font-bold text-sm">{ev.title}</h4>
              <p className="text-xs text-amber-600 mt-1">
                {new Date(ev.event_date).toLocaleString("ar-EG")}
              </p>
              {ev.description && <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{ev.description}</p>}
            </div>
            <button
              type="button"
              onClick={() => handleDelete(ev.id)}
              className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
