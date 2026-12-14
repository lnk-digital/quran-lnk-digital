import { Navbar } from "@/components/Navbar";
import { AuthProvider, useAuth } from "@/context/AuthContext";
import { ThemeProvider } from "@/context/ThemeContext";
import { AdminPanel } from "@/dashboards/AdminPanel";
import { StudentPortal } from "@/dashboards/StudentPortal";
import { SupervisorPanel } from "@/dashboards/SupervisorPanel";
import { TeacherDashboard } from "@/dashboards/TeacherDashboard";
import { AuthPages } from "@/pages/AuthPages";

function AppContent() {
  const { user, loading } = useAuth();

  return (
    <div className="min-h-screen islamic-pattern-bg transition-colors duration-200">
      <Navbar />
      <main className="pb-12">
        {loading ? (
          <div className="flex items-center justify-center py-24">
            <div className="rounded-2xl bg-white dark:bg-slate-900 px-6 py-4 shadow-sm border border-slate-200 dark:border-slate-800 text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              جاري التحميل...
            </div>
          </div>
        ) : !user ? (
          <AuthPages />
        ) : user.role === "student" ? (
          <StudentPortal />
        ) : user.role === "teacher" ? (
          <TeacherDashboard />
        ) : user.role === "supervisor" ? (
          <SupervisorPanel />
        ) : (
          <AdminPanel />
        )}
      </main>
    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
