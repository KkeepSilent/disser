import "server-only";
import { randomBytes, scrypt as derive, timingSafeEqual } from "node:crypto";
const scrypt = (password: string, salt: string) => new Promise<Buffer>((resolve, reject) => {
  derive(password, salt, 64, { N: 65536, r: 8, p: 1, maxmem: 128 * 1024 * 1024 }, (error, key) => error ? reject(error) : resolve(key));
});
export function strongPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 14 && value.length <= 128 && new Set(value).size >= 6;
}
export async function hashStaffPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await scrypt(password, salt);
  return `scrypt:${salt}:${key.toString("hex")}`;
}
const dummy = `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`;
export async function verifyStaffPassword(password: string, hash = dummy) {
  const parts = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/.exec(hash);
  const key = await scrypt(password, parts?.[1] ?? "0".repeat(32));
  return timingSafeEqual(key, Buffer.from(parts?.[2] ?? "0".repeat(128), "hex")) && Boolean(parts);
}
