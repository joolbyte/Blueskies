import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { openDatabase } from "./database.ts";
import { accessCode, owner } from "./schema.ts";
export type DB = ReturnType<typeof openDatabase>["db"];

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) =>
    scrypt(
      password,
      salt,
      64,
      { N: 131072, r: 8, p: 1, maxmem: 160 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    ),
  );
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  return [salt, (await derive(password, salt)).toString("hex")].join(":");
}
export async function verify(password: string, stored: string) {
  const [salt, key] = stored.split(":");
  return timingSafeEqual(await derive(password, salt), Buffer.from(key, "hex"));
}
function digest(code: string) {
  return createHash("sha256").update(code).digest("hex");
}
export function issueCode(db: DB) {
  const code = randomBytes(24).toString("base64url");
  return db.transaction(
    (tx) => {
      const purpose = tx.select({ id: owner.id }).from(owner).get()
        ? "recover"
        : "setup";
      tx.delete(accessCode).run();
      tx.insert(accessCode)
        .values({
          id: 1,
          digest: digest(code),
          purpose,
          expires: Date.now() + 15 * 60000,
        })
        .run();
      return { purpose, code };
    },
    { behavior: "immediate" },
  );
}
export function matchesCode(code: string, purpose: "setup" | "recover") {
  return and(
    eq(accessCode.digest, digest(code)),
    eq(accessCode.purpose, purpose),
    gt(accessCode.expires, Date.now()),
  );
}
