/**
 * The first admin user created with a new company (platform staff, Add account). The backend
 * emails them a welcome with a link to set their own password (A5). Pure, so it's unit tested.
 */
import { isValidEmail, isValidUsername } from "./validation";

export type FirstAdmin = { adminName: string; adminEmail: string; adminUsername: string };
type Errors = Record<string, string>;

export const emptyFirstAdmin = (): FirstAdmin => ({ adminName: "", adminEmail: "", adminUsername: "" });

const same = (a: string | null | undefined, b: string) => (a ?? "").trim().toLowerCase() === b.trim().toLowerCase();

/** Name, email and username are required; email and username are unique across every company (API rule). */
export function validateFirstAdmin(v: FirstAdmin, users: Array<{ email?: string | null; username?: string | null }>): Errors {
  const errors: Errors = {};
  if (!v.adminName.trim()) errors.adminName = "required";
  if (!v.adminEmail.trim()) errors.adminEmail = "required";
  else if (!isValidEmail(v.adminEmail)) errors.adminEmail = "email";
  else if (users.some((u) => same(u.email, v.adminEmail))) errors.adminEmail = "duplicateEmail";
  if (!v.adminUsername.trim()) errors.adminUsername = "required";
  else if (!isValidUsername(v.adminUsername)) errors.adminUsername = "username";
  else if (users.some((u) => same(u.username, v.adminUsername))) errors.adminUsername = "duplicateUsername";
  return errors;
}

/** The API's message when the welcome email can't be sent (A6). Safe to show; the app shows its own translation. */
export const WELCOME_EMAIL_FAILED = "The welcome email could not be sent. Please check the mail settings and try again.";

/**
 * What createCompany says about the first admin's welcome email (A6): "sent", "failed", or "unknown"
 * (no email was tried, or the API doesn't return `welcomeEmailSent` yet).
 */
export function welcomeEmailOutcome(res: { welcomeEmailSent?: boolean | null }): "sent" | "failed" | "unknown" {
  if (res.welcomeEmailSent === true) return "sent";
  if (res.welcomeEmailSent === false) return "failed";
  return "unknown";
}

/** The new admin's user id, found by email in the user list (createCompany returns the company, not the user). */
export function findUserIdByEmail(users: Array<{ id: string; email?: string | null }>, email: string): string | null {
  return users.find((u) => same(u.email, email))?.id ?? null;
}
