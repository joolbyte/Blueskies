import { z } from "zod";
export const healthPath = "/api/health";
export const healthQuery = z.strictObject({});
export const healthResponse = z.strictObject({
  status: z.literal("ok"),
  database: z.literal("ready"),
});
export type Health = z.infer<typeof healthResponse>;
export const errorResponse = z.strictObject({
  error: z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
  }),
});
export const statuses = [
  "Online",
  "Away",
  "Busy",
  "Be right back",
  "Appear offline",
] as const;
const timezone = z
  .string()
  .max(80)
  .refine((value) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return !/^[+-]/.test(value);
    } catch {
      return false;
    }
  }, "Enter a valid time zone such as Europe/Oslo.");
const username = z
  .string()
  .trim()
  .regex(
    /^[a-zA-Z0-9._-]{1,40}$/,
    "Use 1–40 letters, numbers, dots, underscores or hyphens for your username.",
  );
const password = z
  .string()
  .min(12, "Use at least 12 characters for your password.")
  .max(256);
const code = z.string().trim().min(1).max(100);
export const login = z.strictObject({
  username,
  password: z.string().min(1).max(256),
});
export const setup = z.strictObject({ username, password, timezone, code });
export const recovery = z.strictObject({ password, code });
export const changePassword = z.strictObject({
  current: z.string().min(1).max(256),
  password,
});
export const profile = z.strictObject({
  displayName: z.string().trim().min(1, "Enter a display name.").max(64),
  personalMessage: z.string().max(160),
  status: z.enum(statuses),
  birthday: z.union([z.literal(""), z.iso.date()]),
  biography: z.string().max(1500),
  pronouns: z.string().max(60),
  location: z.string().max(100),
  timezone,
});
export type Profile = z.infer<typeof profile>;
export const account = z.strictObject({
  username,
  profile,
  hasAvatar: z.boolean(),
});
export type Account = z.infer<typeof account>;
export const sessionState = z.strictObject({
  configured: z.boolean(),
  account: account.nullable(),
});
export type SessionState = z.infer<typeof sessionState>;
export const avatarLimit = 2 * 1024 * 1024;
