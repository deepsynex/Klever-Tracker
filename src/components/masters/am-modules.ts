import type { PermissionModule } from "@/lib/permissions";
import {
  BellRing,
  Blocks,
  Building2,
  CircleUserRound,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- icons of the menu entries hidden below
  Gauge,
  IdCard,
  KeyRound,
  Map,
  Network,
  Repeat,
  ScrollText,
  ShieldCheck,
  Users,
  type LucideIcon,
} from "lucide-react";

// Short top-level addresses (/accounts, /users …): the pages live in the (account) route group.
export const CHANGE_PASSWORD_HREF = "/change-password";
export const PROFILE_HREF = "/profile";
export const AUDIT_HREF = "/audit-log";
export const MAP_SETTINGS_HREF = "/map-settings";

/**
 * Account Management sub-modules, in the reference site's order (Staff and Passenger are out of
 * scope). Shared by the Account & settings dropdown and the section guard. `perm`: as in VM_MODULES (My profile and Change Password
 * are for everyone). `superAdmin`: platform super admins only (platform-wide settings).
 * `platformOnly`: platform staff only (no company of their own). `companyOnly`: company users only.
 */
export const AM_MODULES: Array<{
  key: string;
  href: string;
  icon: LucideIcon;
  perm?: PermissionModule[];
  superAdmin?: boolean;
  platformOnly?: boolean;
  companyOnly?: boolean;
}> = [
  { key: "accounts", href: "/accounts", icon: Building2, perm: ["core"] },
  { key: "users", href: "/users", icon: Users, perm: ["core"] },
  { key: "drivers", href: "/drivers", icon: IdCard, perm: ["drivers"] },
  // The platform admin sets what each company may use (Company permissions); company admins
  // give their own roles access within that (User permissions).
  { key: "roles", href: "/roles", icon: ShieldCheck, perm: ["core"], companyOnly: true },
  { key: "companyPermissions", href: "/company-permissions", icon: Blocks, platformOnly: true },
  { key: "departments", href: "/departments", icon: Network, perm: ["department"] },
  { key: "notificationRules", href: "/notification-rules", icon: BellRing, perm: ["alerts"] },
  { key: "auditLog", href: AUDIT_HREF, icon: ScrollText, perm: ["admin"] },
  // The API reads the device log with admin → view (backend DL3 asks for a vehicles right).
  { key: "deviceLog", href: "/device-log", icon: Repeat, perm: ["vehicles"] },
  { key: "profile", href: PROFILE_HREF, icon: CircleUserRound },
  { key: "changePassword", href: CHANGE_PASSWORD_HREF, icon: KeyRound },
  // Hidden from the menu for now (the page still works by address); uncomment to show again.
  // { key: "driverBehaviour", href: "/driver-behaviour", icon: Gauge, perm: ["other"] },
  { key: "mapSettings", href: MAP_SETTINGS_HREF, icon: Map, superAdmin: true },
];
