import { isAbsolute, relative, resolve, sep } from "node:path";
import { z } from "zod";

const configSchema = z.object({
  BLUESKIES_HTTPS: z.enum(["true", "false"]).default("false"),
  BLUESKIES_HOST: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9.:-]+$/)
    .default("127.0.0.1"),
  BLUESKIES_PORT: z
    .string()
    .regex(/^\d+$/)
    .default("3000")
    .transform(Number)
    .pipe(z.int().min(1).max(65535)),
  BLUESKIES_DATA_DIR: z.string().trim().min(1).default("data"),
});
export function config(env: NodeJS.ProcessEnv = process.env) {
  const parsed = configSchema.safeParse(env);
  if (!parsed.success)
    throw new Error(
      "Invalid configuration for " +
        parsed.error.issues.map((i) => i.path.join(".")).join(", "),
    );
  const {
    BLUESKIES_HOST: host,
    BLUESKIES_PORT: port,
    BLUESKIES_DATA_DIR: dir,
  } = parsed.data;
  const dataDir = resolve(dir);
  for (const root of ["dist", "apps/web", "packages/shared", "node_modules"]) {
    const path = relative(root, dataDir);
    if (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`))
      throw new Error(
        "Invalid configuration for BLUESKIES_DATA_DIR. Use a private directory outside build and web files.",
      );
  }
  return {
    host,
    port,
    dataDir,
    secure: parsed.data.BLUESKIES_HTTPS === "true",
  };
}
