/** What's wrong with a new password, in plain words — or null when it's fine. */
export function passwordProblem(password: string, email?: string): string | null {
  if (password.length < 10) return "Use at least 10 characters for the password";
  if (password.length > 200) return "Password is too long";
  const p = password.toLowerCase();
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && p.includes(local)) return "Password cannot contain your email name";
  if (COMMON.some((c) => p.includes(c)) && new Set(p).size < 8) return "Password is too weak.";
  if (/^(.)\1+$/.test(p) || "0123456789abcdefghijklmnopqrstuvwxyz".includes(p) || "qwertyuiopasdfghjklzxcvbnm".includes(p)) return "Password is too weak.";
  return null;
}

const COMMON = ["password", "123456", "qwerty", "letmein", "welcome", "builder", "construction", "admin", "iloveyou", "monkey", "dragon", "football", "baseball"];
