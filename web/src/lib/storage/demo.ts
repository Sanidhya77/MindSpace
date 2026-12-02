import fs from "node:fs";
import path from "node:path";
import { getDataDir } from "../config";
import type { CaptureItem } from "../types";

export function getUserFilesDir(userId: string): string {
  const safeUserId = userId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const dir = path.join(getDataDir(), "files", safeUserId);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

export function extFromMimeOrName(mimeType?: string | null, fileName?: string | null): string {
  if (fileName) {
    const ext = path.extname(fileName).replace(/^\./, "").toLowerCase();
    if (ext && /^[a-z0-9]{1,8}$/.test(ext)) return ext;
  }
  switch ((mimeType || "").toLowerCase()) {
    case "image/png":
      return "png";
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/webp":
      return "webp";
    case "image/gif":
      return "gif";
    default:
      return "bin";
  }
}

export function writeDemoFile(
  userId: string,
  itemId: string,
  ext: string,
  buffer: Buffer
): string {
  const dir = getUserFilesDir(userId);
  const safeId = itemId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const fileName = `${safeId}.${ext}`;
  const fullPath = path.join(dir, fileName);
  fs.writeFileSync(fullPath, buffer);
  return fileName;
}

export function readDemoFile(userId: string, fileName: string): Buffer | null {
  const dir = getUserFilesDir(userId);
  const safeName = path.basename(fileName);
  const fullPath = path.join(dir, safeName);
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

export function deleteDemoFile(userId: string, fileName: string | null) {
  if (!fileName) return;
  const dir = getUserFilesDir(userId);
  const safeName = path.basename(fileName);
  const fullPath = path.join(dir, safeName);
  if (fs.existsSync(fullPath)) {
    fs.unlinkSync(fullPath);
  }
}

export function getDemoDriveFileId(item: CaptureItem): string {
  return item.driveFileId || `demo-drive-${item.id.slice(0, 8)}`;
}
