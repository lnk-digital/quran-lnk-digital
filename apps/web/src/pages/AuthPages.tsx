import {
  BookOpen,
  CheckCircle2,
  KeyRound,
  LogIn,
  Mail,
  UserPlus,
  Users,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/context/AuthContext";
import { api, ApiError } from "@/lib/api";

type AuthView = "login" | "register_student" | "register_teacher" | "forgot_password" | "reset_password";

export function AuthPages() {
  const { login } = useAuth();
  const [view, setView] = useState<AuthView>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("reset_token") ? "reset_password" : "login";
  });

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Login state
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");

  // Student register state
  const [stName, setStName] = useState("");
  const [stEmail, setStEmail] = useState("");
  const [stPassword, setStPassword] = useState("");
  const [stPhone, setStPhone] = useState("");
  const [stWhatsapp, setStWhatsapp] = useState("");
  const [stGender, setStGender] = useState<"male" | "female">("male");
  const [stAgeGroup, setStAgeGroup] = useState<"adult" | "child">("adult");

  // Teacher register state
  const [tcName, setTcName] = useState("");
  const [tcEmail, setTcEmail] = useState("");
  const [tcPassword, setTcPassword] = useState("");
  const [tcPhone, setTcPhone] = useState("");
  const [tcWhatsapp, setTcWhatsapp] = useState("");
  const [tcGender, setTcGender] = useState<"male" | "female">("male");
  const [tcJob, setTcJob] = useState("");
  const [tcMemorization, setTcMemorization] = useState("");
  const [tcBio, setTcBio] = useState("");

  // Password reset state
  const [forgotEmail, setForgotEmail] = useState("");
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get("reset_token") ?? "",
  );
  const [newPassword, setNewPassword] = useState("");

  const switchView = (next: AuthView) => {
    setView(next);
    setError(null);
    setSuccess(null);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await login(loginEmail, loginPassword);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "حدث خطأ أثناء تسجيل الدخول. تأكد من البيانات.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleStudentRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await api.post(
        "/api/auth/register/student",
        {
          name: stName,
          email: stEmail,
          password: stPassword,
          phone: stPhone,
          whatsapp: stWhatsapp,
          gender: stGender,
          age_group: stAgeGroup,
        },
        { skipAuth: true },
      );
      setSuccess("تم إنشاء حساب الطالب بنجاح! يمكنك تسجيل الدخول الآن.");
      setLoginEmail(stEmail);
      setView("login");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "تعذر إنشاء الحساب. تحقق من الحقول المدخلة.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTeacherRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await api.post(
        "/api/auth/register/teacher",
        {
          name: tcName,
          email: tcEmail,
          password: tcPassword,
          phone: tcPhone,
          whatsapp: tcWhatsapp || undefined,
          gender: tcGender,
          job: tcJob,
          memorization_details: tcMemorization,
          bio: tcBio,
        },
        { skipAuth: true },
      );
      setSuccess(
        "تم إرسال طلب تسجيل المعلم بنجاح، وهو الآن بانتظار موافقة إدارة المنصة.",
      );
      setView("login");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "تعذر إرسال طلب التسجيل. تحقق من الحقول.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await api.post(
        "/api/auth/forgot-password",
        { email: forgotEmail },
        { skipAuth: true },
      );
      setSuccess(
        "إذا كان البريد الإلكتروني مسجلاً لدينا، فقد تم إرسال رابط استعادة كلمة المرور.",
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "تعذر إرسال الطلب.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await api.post(
        "/api/auth/reset-password",
        { token: resetToken, new_password: newPassword },
        { skipAuth: true },
      );
      setSuccess("تم تغيير كلمة المرور بنجاح! يمكنك تسجيل الدخول الآن.");
      setView("login");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "الرمز غير صالح أو منتهي الصلاحية.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20 outline-none transition";
  const labelCls =
    "block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5";

  return (
    <div className="min-h-[calc(100vh-4rem)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-xl">
        {/* Hero Quranic Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-emerald-800 text-amber-300 shadow-lg mb-3">
            <BookOpen className="w-7 h-7" />
          </div>
          <h2 className="font-quran text-3xl font-bold text-emerald-900 dark:text-emerald-300">
            ﴿ وَلَقَدْ يَسَّرْنَا الْقُرْآنَ لِلذِّكْرِ ﴾
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            مرحباً بك في بوابة حلقات تحفيظ القرآن الكريم
          </p>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-2 mb-5 p-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <button
            type="button"
            onClick={() => switchView("login")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition ${
              view === "login"
                ? "bg-emerald-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>دخول</span>
          </button>
          <button
            type="button"
            onClick={() => switchView("register_student")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition ${
              view === "register_student"
                ? "bg-emerald-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>تسجيل طالب</span>
          </button>
          <button
            type="button"
            onClick={() => switchView("register_teacher")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs sm:text-sm font-semibold transition ${
              view === "register_teacher"
                ? "bg-emerald-800 text-white shadow-sm"
                : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            }`}
          >
            <Users className="w-4 h-4" />
            <span>انضمام معلم</span>
          </button>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-emerald-900/10 dark:border-slate-800 shadow-xl p-6 sm:p-8">
          {error && (
            <div className="mb-4 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 px-4 py-3 text-sm text-rose-800 dark:text-rose-200">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {view === "login" && (
            <form onSubmit={handleLogin} className="space-y-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                تسجيل الدخول إلى حسابك
              </h3>
              <div>
                <label className={labelCls}>البريد الإلكتروني</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className={inputCls}
                  placeholder="example@domain.com"
                  dir="ltr"
                />
              </div>
              <div>
                <label className={labelCls}>كلمة المرور</label>
                <input
                  type="password"
                  required
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  className={inputCls}
                  placeholder="••••••••"
                  dir="ltr"
                />
              </div>
              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => switchView("forgot_password")}
                  className="text-emerald-700 dark:text-emerald-400 hover:underline font-medium"
                >
                  نسيت كلمة المرور؟
                </button>
                <button
                  type="button"
                  onClick={() => switchView("reset_password")}
                  className="text-amber-600 dark:text-amber-400 hover:underline font-medium"
                >
                  لدي رمز استعادة
                </button>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition"
              >
                {submitting ? "جاري التحقق..." : "تسجيل الدخول"}
              </button>
            </form>
          )}

          {view === "register_student" && (
            <form onSubmit={handleStudentRegister} className="space-y-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                إنشاء حساب طالب جديد
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>الاسم الكامل</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={stName}
                    onChange={(e) => setStName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>البريد الإلكتروني</label>
                  <input
                    type="email"
                    required
                    value={stEmail}
                    onChange={(e) => setStEmail(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>رقم الهاتف</label>
                  <input
                    type="tel"
                    required
                    minLength={6}
                    value={stPhone}
                    onChange={(e) => setStPhone(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>رقم الواتساب</label>
                  <input
                    type="tel"
                    required
                    minLength={6}
                    value={stWhatsapp}
                    onChange={(e) => setStWhatsapp(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>الجنس</label>
                  <select
                    value={stGender}
                    onChange={(e) =>
                      setStGender(e.target.value as "male" | "female")
                    }
                    className={inputCls}
                  >
                    <option value="male">ذكر</option>
                    <option value="female">أنثى</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>الفئة العمرية</label>
                  <select
                    value={stAgeGroup}
                    onChange={(e) =>
                      setStAgeGroup(e.target.value as "adult" | "child")
                    }
                    className={inputCls}
                  >
                    <option value="adult">بالغ</option>
                    <option value="child">طفل / ناشئ</option>
                  </select>
                </div>
              </div>
              <div>
                <label className={labelCls}>كلمة المرور (8 أحرف على الأقل)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={stPassword}
                  onChange={(e) => setStPassword(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition"
              >
                {submitting ? "جاري التسجيل..." : "إنشاء حساب الطالب"}
              </button>
            </form>
          )}

          {view === "register_teacher" && (
            <form onSubmit={handleTeacherRegister} className="space-y-4">
              <h3 className="text-lg font-bold text-slate-800 dark:text-slate-100">
                تقديم طلب انضمام كمعلم
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>الاسم الكامل</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={tcName}
                    onChange={(e) => setTcName(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div>
                  <label className={labelCls}>البريد الإلكتروني</label>
                  <input
                    type="email"
                    required
                    value={tcEmail}
                    onChange={(e) => setTcEmail(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>رقم الهاتف</label>
                  <input
                    type="tel"
                    required
                    minLength={6}
                    value={tcPhone}
                    onChange={(e) => setTcPhone(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>رقم الواتساب (اختياري)</label>
                  <input
                    type="tel"
                    value={tcWhatsapp}
                    onChange={(e) => setTcWhatsapp(e.target.value)}
                    className={inputCls}
                    dir="ltr"
                  />
                </div>
                <div>
                  <label className={labelCls}>الجنس</label>
                  <select
                    value={tcGender}
                    onChange={(e) =>
                      setTcGender(e.target.value as "male" | "female")
                    }
                    className={inputCls}
                  >
                    <option value="male">ذكر</option>
                    <option value="female">أنثى</option>
                  </select>
                </div>
                <div>
                  <label className={labelCls}>المسمى الوظيفي / التخصص</label>
                  <input
                    type="text"
                    required
                    value={tcJob}
                    onChange={(e) => setTcJob(e.target.value)}
                    className={inputCls}
                    placeholder="معلم قرآن مجاز"
                  />
                </div>
              </div>
              <div>
                <label className={labelCls}>تفاصيل الحفظ والإجازات</label>
                <textarea
                  required
                  rows={2}
                  value={tcMemorization}
                  onChange={(e) => setTcMemorization(e.target.value)}
                  className={inputCls}
                  placeholder="حافظ لكتاب الله كاملاً مع إجازة برواية حفص..."
                />
              </div>
              <div>
                <label className={labelCls}>نبذة تعريفية</label>
                <textarea
                  required
                  rows={2}
                  value={tcBio}
                  onChange={(e) => setTcBio(e.target.value)}
                  className={inputCls}
                  placeholder="خبرة 5 سنوات في تحفيظ القرآن عن بعد..."
                />
              </div>
              <div>
                <label className={labelCls}>كلمة المرور (8 أحرف على الأقل)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={tcPassword}
                  onChange={(e) => setTcPassword(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white font-semibold text-sm shadow-sm transition"
              >
                {submitting ? "جاري الإرسال..." : "إرسال طلب الانضمام"}
              </button>
            </form>
          )}

          {view === "forgot_password" && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <Mail className="w-5 h-5" />
                <h3 className="text-lg font-bold">استعادة كلمة المرور</h3>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                أدخل بريدك الإلكتروني وسنرسل لك رمز استعادة كلمة المرور.
              </p>
              <div>
                <label className={labelCls}>البريد الإلكتروني</label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white font-semibold text-sm transition"
                >
                  {submitting ? "جاري الإرسال..." : "إرسال رابط الاستعادة"}
                </button>
                <button
                  type="button"
                  onClick={() => switchView("login")}
                  className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  رجوع
                </button>
              </div>
            </form>
          )}

          {view === "reset_password" && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
                <KeyRound className="w-5 h-5" />
                <h3 className="text-lg font-bold">تعيين كلمة مرور جديدة</h3>
              </div>
              <div>
                <label className={labelCls}>رمز الاستعادة (Token)</label>
                <input
                  type="text"
                  required
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <div>
                <label className={labelCls}>كلمة المرور الجديدة (8 أحرف على الأقل)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={inputCls}
                  dir="ltr"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white font-semibold text-sm transition"
                >
                  {submitting ? "جاري الحفظ..." : "حفظ كلمة المرور"}
                </button>
                <button
                  type="button"
                  onClick={() => switchView("login")}
                  className="py-2.5 px-4 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold"
                >
                  رجوع
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
