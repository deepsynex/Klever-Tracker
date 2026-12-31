import { describe, expect, it } from "vitest";
import { findUserIdByEmail, validateFirstAdmin, welcomeEmailOutcome } from "./first-admin";

describe("validateFirstAdmin", () => {
  const users = [{ email: "ops@acme.ae", username: "acme.admin" }];

  it("needs a name, a valid email and a valid username", () => {
    expect(validateFirstAdmin({ adminName: "", adminEmail: "", adminUsername: "" }, [])).toEqual({
      adminName: "required",
      adminEmail: "required",
      adminUsername: "required",
    });
    expect(validateFirstAdmin({ adminName: "A", adminEmail: "not-an-email", adminUsername: "a b" }, [])).toEqual({
      adminEmail: "email",
      adminUsername: "username",
    });
  });

  it("rejects an email or username another user already has (any company)", () => {
    expect(validateFirstAdmin({ adminName: "A", adminEmail: "OPS@acme.ae", adminUsername: "Acme.Admin" }, users)).toEqual({
      adminEmail: "duplicateEmail",
      adminUsername: "duplicateUsername",
    });
    expect(validateFirstAdmin({ adminName: "A", adminEmail: "new@acme.ae", adminUsername: "new@acme.ae" }, users)).toEqual({});
  });
});

describe("welcome email (A6)", () => {
  it("reads createCompany's result", () => {
    expect(welcomeEmailOutcome({ welcomeEmailSent: true })).toBe("sent");
    expect(welcomeEmailOutcome({ welcomeEmailSent: false })).toBe("failed");
    expect(welcomeEmailOutcome({ welcomeEmailSent: null })).toBe("unknown");
    expect(welcomeEmailOutcome({})).toBe("unknown");
  });

  it("finds the new admin by email, ignoring case and spaces", () => {
    const users = [
      { id: "7", email: "ops@acme.ae" },
      { id: "9", email: "Alice@Example.com" },
    ];
    expect(findUserIdByEmail(users, " alice@example.com ")).toBe("9");
    expect(findUserIdByEmail(users, "bob@example.com")).toBeNull();
  });
});
