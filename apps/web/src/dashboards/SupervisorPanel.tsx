import {
  Calendar,
  CreditCard,
  HelpCircle,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DashboardShell, type DashboardTab } from "@/components/DashboardShell";
import { useAuth } from "@/context/AuthContext";
import {
  EventsManagementPanel,
  PaymentsReviewPanel,
  StudentsDevicesPanel,
  TicketsSupportPanel,
  TransfersScreeningPanel,
} from "@/dashboards/OperationsTabs";
import { api, ApiError } from "@/lib/api";
import type {
  AuthUser,
  EventItem,
  PaymentItem,
  TicketItem,
  TransferItem,
} from "@/types/api";

export function SupervisorPanel() {
  const { user } = useAuth();
  const perms = user?.supervisor_permissions ?? {
    can_manage_payments: false,
    can_manage_students: false,
    can_reset_devices: false,
    can_manage_tickets: false,
    can_manage_content: false,
  };

  const tabs = useMemo<DashboardTab[]>(() => {
    const list: DashboardTab[] = [];
    if (perms.can_manage_payments) {
      list.push({ id: "payments", label: "مراجعة المدفوعات", icon: CreditCard });
    }
    if (perms.can_manage_tickets) {
      list.push({ id: "tickets", label: "تذاكر الدعم", icon: HelpCircle });
    }
    if (perms.can_manage_students) {
      list.push({ id: "transfers", label: "طلبات النقل", icon: RefreshCw });
    }
    if (perms.can_manage_students || perms.can_reset_devices) {
      list.push({ id: "students", label: "الطلاب والأجهزة", icon: Users });
    }
    if (perms.can_manage_content) {
      list.push({ id: "events", label: "الفعاليات", icon: Calendar });
    }
    return list;
  }, [
    perms.can_manage_payments,
    perms.can_manage_tickets,
    perms.can_manage_students,
    perms.can_reset_devices,
    perms.can_manage_content,
  ]);

  const [activeTab, setActiveTab] = useState<string>(() => tabs[0]?.id ?? "none");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [students, setStudents] = useState<AuthUser[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);

  useEffect(() => {
    if (tabs.length > 0 && !tabs.some((t) => t.id === activeTab)) {
      setActiveTab(tabs[0].id);
    }
  }, [tabs, activeTab]);

  const onNotify = (type: "success" | "error", text: string) =>
    setBanner({ type, text });

  const loadPermittedData = useCallback(async () => {
    try {
      const jobs: Promise<void>[] = [];
      if (perms.can_manage_payments) {
        jobs.push(
          api
            .get<{ payments: PaymentItem[] }>("/api/admin/payments")
            .then((r) => setPayments(r.payments)),
        );
      }
      if (perms.can_manage_tickets) {
        jobs.push(
          api
            .get<{ tickets: TicketItem[] }>("/api/tickets")
            .then((r) => setTickets(r.tickets)),
        );
      }
      if (perms.can_manage_students) {
        jobs.push(
          api
            .get<{ transfers: TransferItem[] }>("/api/transfers")
            .then((r) => setTransfers(r.transfers)),
        );
        jobs.push(
          api
            .get<{ users: AuthUser[] }>("/api/admin/users?role=student")
            .then((r) => setStudents(r.users)),
        );
      }
      if (perms.can_manage_content) {
        jobs.push(
          api
            .get<{ events: EventItem[] }>("/api/events")
            .then((r) => setEvents(r.events)),
        );
      }
      await Promise.all(jobs);
    } catch (err) {
      onNotify("error", err instanceof ApiError ? err.message : "تعذر تحميل البيانات");
    }
  }, [
    perms.can_manage_payments,
    perms.can_manage_tickets,
    perms.can_manage_students,
    perms.can_manage_content,
  ]);

  useEffect(() => {
    void loadPermittedData();
  }, [loadPermittedData]);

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

  if (tabs.length === 0) {
    return (
      <div className="max-w-3xl mx-auto p-6">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 text-center space-y-2">
          <ShieldCheck className="w-10 h-10 text-amber-600 mx-auto" />
          <h2 className="text-lg font-bold">لوحة المشرف</h2>
          <p className="text-sm text-slate-500">
            لا توجد صلاحيات مفعلة لحسابك حالياً. يرجى التواصل مع مدير المنصة.
          </p>
        </div>
      </div>
    );
  }

  return (
    <DashboardShell
      title={`لوحة المشرف — ${user?.name ?? ""}`}
      subtitle="صلاحيات التشغيل والمتابعة المخصصة لحسابك"
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      banner={banner}
      onDismissBanner={() => setBanner(null)}
    >
      {activeTab === "payments" && perms.can_manage_payments && (
        <PaymentsReviewPanel
          payments={payments}
          rejectionReasons={[]}
          onReload={loadPermittedData}
          onNotify={onNotify}
        />
      )}

      {activeTab === "tickets" && perms.can_manage_tickets && (
        <TicketsSupportPanel
          tickets={tickets}
          cannedResponses={[]}
          onReload={loadPermittedData}
          onNotify={onNotify}
        />
      )}

      {activeTab === "transfers" && perms.can_manage_students && (
        <TransfersScreeningPanel
          transfers={transfers}
          isAdmin={false}
          onReload={loadPermittedData}
          onNotify={onNotify}
        />
      )}

      {activeTab === "students" && (perms.can_manage_students || perms.can_reset_devices) && (
        <StudentsDevicesPanel
          users={students}
          canResetDevices={perms.can_reset_devices}
          onSearch={handleSearchStudents}
          onReload={loadPermittedData}
          onNotify={onNotify}
        />
      )}

      {activeTab === "events" && perms.can_manage_content && (
        <EventsManagementPanel
          events={events}
          onReload={loadPermittedData}
          onNotify={onNotify}
        />
      )}
    </DashboardShell>
  );
}
