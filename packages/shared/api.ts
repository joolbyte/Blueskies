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
