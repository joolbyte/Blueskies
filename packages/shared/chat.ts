import { z } from "zod";

export const endpoint = z.strictObject({
  url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      try {
        const url = new URL(value);
        return (
          ["http:", "https:"].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          url.pathname === "/" &&
          !url.search &&
          !url.hash
        );
      } catch {
        return false;
      }
    }, "Enter an HTTP or HTTPS server address with no path or credentials.")
    .transform((value) => new URL(value).origin),
});
export const settings = endpoint.extend({ model: z.string().trim().max(200) });
export type Settings = z.infer<typeof settings>;
export const modelList = z.array(z.string().min(1).max(200)).max(5000);
export const submission = z.strictObject({
  key: z.uuid(),
  text: z.string().trim().min(1).max(4000),
});
export const states = [
  "queued",
  "generating",
  "typing",
  "pause",
  "failed",
  "done",
] as const;
export const message = z.strictObject({
  id: z.int(),
  turnId: z.int(),
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  at: z.int(),
});
export const transcript = z.strictObject({
  messages: z.array(message),
  active: z
    .strictObject({
      id: z.int(),
      state: z.enum(states),
      deadline: z.int().nullable(),
      error: z.string().nullable(),
    })
    .nullable(),
  queued: z.int(),
});
export type Transcript = z.infer<typeof transcript>;
export const unread = z.record(z.uuid(), z.int());
export const event = z.strictObject({
  buddyId: z.uuid(),
  turnId: z.int(),
  type: z.enum([
    "turn.started",
    "typing.started",
    "typing.stopped",
    "message.delivered",
    "turn.failed",
    "read",
    "deleted",
  ]),
  deadline: z.int().optional(),
  message: message.optional(),
});
export type ChatEvent = z.infer<typeof event>;
