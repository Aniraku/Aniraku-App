import { describe, expect, it } from "vitest";
import {
  emailProblemOrTypo,
  emailTypoSuggestion,
  friendlyAuthError,
  passwordProblem,
  passwordStrength,
  usernameProblem,
  validateEmail,
} from "@/lib/auth-validation";

describe("validateEmail", () => {
  it("accepts ordinary addresses", () => {
    expect(validateEmail("viewer@gmail.com")).toBeNull();
    expect(validateEmail("  spaced@proton.me  ")).toBeNull();
    expect(validateEmail("odd.name+tag@sub.example.co.uk")).toBeNull();
  });

  it("rejects broken shapes", () => {
    expect(validateEmail("")).toMatch(/enter/i);
    expect(validateEmail("no-at-sign")).toMatch(/valid/i);
    expect(validateEmail("two@@ats.com")).toMatch(/valid/i);
    expect(validateEmail("has space@gmail.com")).toMatch(/spaces/i);
    expect(validateEmail("dots..dots@gmail.com")).toMatch(/consecutive/i);
    expect(validateEmail("nolocal@")).toMatch(/valid/i);
    expect(validateEmail("nodomain@localhost")).toMatch(/valid/i);
    expect(validateEmail(`${"x".repeat(250)}@gmail.com`)).toMatch(/too long/i);
  });
});

describe("emailTypoSuggestion", () => {
  it("suggests the obvious fat-finger domains", () => {
    expect(emailTypoSuggestion("viewer@gmial.com")).toBe("viewer@gmail.com");
    expect(emailTypoSuggestion("viewer@gmail.con")).toBe("viewer@gmail.com");
    expect(emailTypoSuggestion("viewer@gmai.com")).toBe("viewer@gmail.com");
    expect(emailTypoSuggestion("viewer@outlok.com")).toBe("viewer@outlook.com");
  });

  it("leaves unknown domains and correct domains alone", () => {
    expect(emailTypoSuggestion("viewer@university.edu")).toBeNull();
    expect(emailTypoSuggestion("viewer@gmail.com")).toBeNull();
    expect(emailTypoSuggestion("viewer@")).toBeNull();
    expect(emailTypoSuggestion("noat.com")).toBeNull();
  });
});

describe("emailProblemOrTypo", () => {
  it("format problems beat typo suggestions", () => {
    expect(emailProblemOrTypo("bad email@gmial.com")).toMatch(/spaces/i);
  });

  it("returns the typo message when the format is fine", () => {
    expect(emailProblemOrTypo("viewer@hotmial.com")).toMatch(/did you mean/i);
    expect(emailProblemOrTypo("viewer@gmail.com")).toBeNull();
  });
});

describe("usernameProblem", () => {
  it("accepts the DB's lowercase handle contract", () => {
    expect(usernameProblem("kira_watches")).toBeNull();
    expect(usernameProblem("abc")).toBeNull();
    expect(usernameProblem("a".repeat(20))).toBeNull();
  });

  it("rejects bad lengths, characters, and official-looking handles", () => {
    expect(usernameProblem("ab")).toMatch(/3–20/);
    expect(usernameProblem("a".repeat(21))).toMatch(/3–20/);
    expect(usernameProblem("Kira")).toBeNull();
    expect(usernameProblem("kira-watches")).toMatch(/letters, numbers/i);
    expect(usernameProblem("admin")).toMatch(/reserved/i);
    expect(usernameProblem("Aniraku")).toMatch(/reserved/i);
  });
});

describe("password rules", () => {
  it("requires 8+ characters but scores strength separately", () => {
    expect(passwordProblem("short")).toMatch(/8 characters/i);
    expect(passwordProblem("longenough")).toBeNull();
    expect(passwordProblem("x".repeat(73))).toMatch(/72/);
    expect(passwordStrength("short").score).toBe(0);
    expect(passwordStrength("longenough").score).toBe(1);
    expect(passwordStrength("longenough7").score).toBe(2);
    expect(passwordStrength("longenough7!").score).toBe(3);
    expect(passwordStrength("longenough7!").label).toBe("Strong");
  });
});

describe("friendlyAuthError", () => {
  it("translates the Supabase errors users actually hit", () => {
    expect(friendlyAuthError({ code: "over_email_send_rate_limit" })).toMatch(/Wait a few minutes/i);
    expect(friendlyAuthError({ message: "Email rate limit exceeded" })).toMatch(/Wait a few minutes/i);
    expect(friendlyAuthError({ code: "weak_password" })).toMatch(/mix letters/i);
    expect(friendlyAuthError({ code: "user_already_exists" })).toMatch(/Sign in instead/i);
    expect(friendlyAuthError({ code: "email_address_invalid" })).toMatch(/rejected/i);
    expect(friendlyAuthError({ code: "signup_disabled" })).toMatch(/paused/i);
  });

  it("preserves unknown errors instead of hiding them", () => {
    expect(friendlyAuthError(new Error("Something specific broke"))).toBe("Something specific broke");
  });
});
