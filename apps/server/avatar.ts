import sharp from "sharp";
import { avatarLimit } from "../../packages/shared/api.ts";
export async function normalizeAvatar(body: unknown, mime: string | undefined) {
  if (!Buffer.isBuffer(body) || body.length > avatarLimit) throw Error();
  const signature = mime === "image/png" ? "89504e470d0a1a0a" : "ffd8ff";
  if (body.subarray(0, signature.length / 2).toString("hex") !== signature)
    throw Error();
  const image = sharp(body, {
    limitInputPixels: 16000000,
    failOn: "warning",
  });
  const info = await image.metadata();
  if (
    !["png", "jpeg"].includes(info.format) ||
    mime !== `image/${info.format}` ||
    (info.pages ?? 1) > 1
  )
    throw Error();
  return await image.rotate().resize(256, 256).png().toBuffer();
}
