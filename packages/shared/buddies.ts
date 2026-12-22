import { z } from "zod";
import { profile } from "./api.ts";

export const groupName = z.string().trim().min(1).max(48);
export const groupInput = z.strictObject({ name: groupName });
const name = z.string().trim().min(1).max(64);
export const character = profile
  .omit({ timezone: true, displayName: true })
  .extend({
    name,
    age: z.int().min(0).max(9999).nullable(),
    interests: z.string().max(500),
    personality: z.string().max(1000),
    tone: z.string().max(300),
    capitalization: z.string().max(200),
    punctuation: z.string().max(200),
    slang: z.string().max(300),
    messageStyle: z.string().max(500),
    brief: z.string().max(12000),
    relationship: z.string().max(2000),
    wpm: z.int().min(1).max(1000),
    model: z.string().trim().max(200),
  })
  .refine(
    (c) => !c.birthday || c.age === null,
    "Enter either age or birthday, or leave both empty.",
  );
export type Character = z.infer<typeof character>;
const id = z.uuid();
const links = z
  .array(id)
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate connections.");
const names = z.array(name).max(200);
const avatar = z
  .string()
  .max(2800000)
  .regex(
    /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/,
    "Expected an embedded PNG or JPEG.",
  )
  .nullable();
const fields = {
  character,
  groupId: id.nullable(),
  connections: links,
  unresolved: names,
};
export const buddyInput = z.strictObject({
  ...fields,
  avatar: avatar.optional(),
});
export const buddy = z.strictObject({ ...fields, id, hasAvatar: z.boolean() });
export type Buddy = z.infer<typeof buddy>;
export const directory = z.strictObject({
  groups: z.array(groupInput.extend({ id })),
  buddies: z.array(buddy),
});
export type Directory = z.infer<typeof directory>;
export const preset = z.strictObject({
  format: z.literal("blueskies-character"),
  version: z.literal(1),
  character,
  avatar,
  group: groupName.nullable(),
  connections: names,
});
export const presetLimit = 3 * 1024 * 1024;
