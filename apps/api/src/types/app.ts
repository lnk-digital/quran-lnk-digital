import type { WorkerEnv } from "@config/platform.config";
import type { UserRole } from "@/lib/jwt";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone: string;
  whatsapp: string | null;
  role: UserRole;
  gender: "male" | "female";
  ageGroup: "adult" | "child";
  status: "pending" | "active" | "suspended";
  deviceId: string | null;
}

export interface SupervisorPermissionRecord {
  id: string;
  supervisorId: string;
  canManagePayments: boolean;
  canManageStudents: boolean;
  canResetDevices: boolean;
  canManageTickets: boolean;
  canManageContent: boolean;
}

export interface AppVariables {
  authUser: AuthUser;
  supervisorPermissions?: SupervisorPermissionRecord;
}

export interface AppEnv {
  Bindings: WorkerEnv;
  Variables: AppVariables;
}
