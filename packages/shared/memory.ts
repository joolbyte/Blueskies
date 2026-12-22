import { z } from "zod";

export const memoryKind = z.enum(["fact", "preference", "event", "joke"]);
export const memoryText = z.string().trim().min(1).max(500);
export const memoryKey = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9 -]{0,79}$/);
export const proposal = z.strictObject({
  key: memoryKey,
  kind: memoryKind,
  text: memoryText,
  importance: z.int().min(1).max(5),
  sourceIds: z.array(z.int().positive()).min(1).max(7),
});
export const extraction = z.strictObject({
  memories: z.array(proposal).max(8),
  relationship: z.string().trim().max(1000),
  summary: z.string().trim().min(1).max(500),
});
export const record = proposal.extend({
  sourceIds: z.array(z.int().positive()).min(1),
  updatedAt: z.int(),
  removed: z.boolean(),
  ownerEdited: z.boolean(),
});
export const memoryState = z.strictObject({
  cursor: z.int(),
  relationship: z.string(),
  relationshipSources: z.array(z.int()),
  summary: z.string(),
  summaryCursor: z.int(),
  memories: z.array(record),
  revision: z.int(),
});
export type MemoryState = z.infer<typeof memoryState>;
export const memoryEdit = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("correct"),
    key: memoryKey,
    text: memoryText,
    revision: z.int(),
  }),
  z.strictObject({
    action: z.literal("remove"),
    key: memoryKey,
    revision: z.int(),
  }),
  z.strictObject({
    action: z.literal("relationship"),
    text: z.string().trim().max(1000),
    revision: z.int(),
  }),
  z.strictObject({ action: z.literal("clearSummary"), revision: z.int() }),
]);
