import { rm } from "node:fs/promises";
import { basename, join } from "node:path";

export const AVATAR_PUBLIC_PREFIX = "/uploads/portal-avatars/";
export const AVATAR_DIRECTORY = join(process.cwd(), "public", "uploads", "portal-avatars");

export async function removeStoredAvatar(value: string | null | undefined) {
  if (!value?.startsWith(AVATAR_PUBLIC_PREFIX)) return;
  const filename = value.slice(AVATAR_PUBLIC_PREFIX.length);
  if (!filename || basename(filename) !== filename || !/^[a-f0-9-]+\.(png|jpg|webp)$/i.test(filename)) {
    return;
  }
  await rm(join(AVATAR_DIRECTORY, filename), { force: true });
}
