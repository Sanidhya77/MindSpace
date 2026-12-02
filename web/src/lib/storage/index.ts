import crypto from "node:crypto";
import { getStorageMode } from "../config";
import { getItemById, listItems, upsertItem } from "../db";
import { logError, logInfo } from "../logger";
import type {
  CaptureItem,
  CreateCaptureInput,
  ItemType,
  UserAccount,
} from "../types";
import {
  deleteDemoFile,
  extFromMimeOrName,
  getDemoDriveFileId,
  readDemoFile,
  writeDemoFile,
} from "./demo";
import {
  downloadFileFromGoogleDrive,
  uploadFileToGoogleDrive,
  upsertItemInGoogleSheet,
} from "./google";

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/i;

export function inferCaptureFields(input: CreateCaptureInput): {
  type: ItemType;
  title: string;
  sourceUrl: string;
  rawText: string;
} {
  const hasFile = Boolean(input.fileBuffer && input.fileBuffer.length > 0);
  const rawText = input.rawText ?? "";
  const trimmedText = rawText.trim();
  let sourceUrl = (input.sourceUrl || "").trim();

  if (!sourceUrl && trimmedText) {
    const match = trimmedText.match(URL_REGEX);
    if (match) {
      sourceUrl = match[0];
    }
  }

  let type: ItemType = input.type || "text";
  if (hasFile || input.mimeType?.startsWith("image/")) {
    type = "image";
  } else if (sourceUrl && (!trimmedText || trimmedText === sourceUrl)) {
    type = "link";
  } else if (sourceUrl && trimmedText.length <= 280 && trimmedText.includes(sourceUrl)) {
    type = "link";
  } else if (sourceUrl && !trimmedText) {
    type = "link";
  } else {
    type = "text";
  }

  let title = (input.title || "").trim();
  if (!title) {
    if (type === "image") {
      title =
        (input.userNote || "").trim().slice(0, 60) ||
        `Screenshot ${new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" })}`;
    } else if (type === "link" && sourceUrl) {
      try {
        const u = new URL(sourceUrl);
        title = `${u.hostname.replace(/^www\./, "")} · Link`;
      } catch {
        title = sourceUrl.slice(0, 60);
      }
    } else {
      title = trimmedText.split(/\r?\n/)[0]?.slice(0, 64) || "Saved Note";
    }
  }

  return {
    type,
    title,
    sourceUrl,
    rawText,
  };
}

export interface SaveCaptureResult {
  item: CaptureItem;
  deduplicated: boolean;
  error?: string;
}

export async function saveCapture(
  user: UserAccount,
  input: CreateCaptureInput
): Promise<SaveCaptureResult> {
  const mode = getStorageMode();
  const itemId = input.id?.trim() || crypto.randomUUID();
  const existing = getItemById(user.id, itemId);

  if (existing && existing.status === "saved") {
    logInfo("capture.deduplicated", { itemId, userId: user.id });
    return { item: existing, deduplicated: true };
  }

  const now = new Date().toISOString();
  const inferred = inferCaptureFields(input);
  const ext = extFromMimeOrName(input.mimeType, input.fileName);

  // Stage binary on disk first so partial/network failures are always recoverable
  let localFileName = existing?.localFileName || null;
  let mimeType = input.mimeType || existing?.mimeType || null;
  let fileSize = existing?.fileSize ?? null;

  if (input.fileBuffer && input.fileBuffer.length > 0) {
    localFileName = writeDemoFile(user.id, itemId, ext, input.fileBuffer);
    mimeType = mimeType || "image/png";
    fileSize = input.fileBuffer.length;
  }

  let item: CaptureItem = existing
    ? {
        ...existing,
        title: input.title?.trim() || existing.title,
        sourceUrl: inferred.sourceUrl || existing.sourceUrl,
        userNote:
          input.userNote !== undefined ? input.userNote : existing.userNote,
        rawText: inferred.rawText || existing.rawText,
        tags: input.tags ?? existing.tags,
        localFileName,
        mimeType,
        fileSize,
        updatedAt: now,
      }
    : {
        id: itemId,
        userId: user.id,
        captureTime: input.captureTime || now,
        type: inferred.type,
        title: inferred.title,
        sourceUrl: inferred.sourceUrl,
        userNote: (input.userNote || "").trim(),
        rawText: inferred.rawText,
        tags: input.tags || [],
        driveFileId: null,
        driveWebViewLink: null,
        localFileName,
        mimeType,
        fileSize,
        status: "queued",
        lastError: null,
        extractedText: "",
        aiSummary: "",
        aiStatus: "disabled",
        aiError: null,
        sourceApp: input.sourceApp || "web",
        storageMode: mode,
        sheetRowNumber: null,
        createdAt: now,
        updatedAt: now,
      };

  item = upsertItem(item);

  return executeSyncSteps(user, item, input.simulateFailure ?? null);
}

export async function retryCaptureSync(
  user: UserAccount,
  itemId: string,
  simulateFailure: "drive" | "sheet" | null = null
): Promise<SaveCaptureResult | null> {
  const existing = getItemById(user.id, itemId);
  if (!existing) return null;
  if (existing.status === "saved") {
    return { item: existing, deduplicated: true };
  }
  return executeSyncSteps(user, existing, simulateFailure);
}

async function executeSyncSteps(
  user: UserAccount,
  item: CaptureItem,
  simulateFailure: "drive" | "sheet" | null
): Promise<SaveCaptureResult> {
  const mode = getStorageMode();
  let current = { ...item, storageMode: mode };

  // Step A: Upload original binary if image/file and not yet uploaded
  if (current.type === "image" && !current.driveFileId) {
    try {
      if (simulateFailure === "drive") {
        throw new Error("Simulated Drive upload failure");
      }

      const fileBytes = current.localFileName
        ? readDemoFile(user.id, current.localFileName)
        : null;
      if (!fileBytes) {
        throw new Error("Staged capture file missing for upload");
      }

      if (mode === "google") {
        const ext = extFromMimeOrName(current.mimeType, current.localFileName);
        const uploaded = await uploadFileToGoogleDrive(
          user,
          current,
          fileBytes,
          `MindSpace_${current.id.slice(0, 8)}.${ext}`,
          current.mimeType || "image/png"
        );
        current.driveFileId = uploaded.driveFileId;
        current.driveWebViewLink = uploaded.webViewLink;
      } else {
        current.driveFileId = getDemoDriveFileId(current);
        current.driveWebViewLink = `/api/items/${current.id}/file`;
      }

      current.status = "partial_drive_only";
      current.lastError = null;
      current.updatedAt = new Date().toISOString();
      current = upsertItem(current);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      logError("capture.drive_upload_failed", err, {
        itemId: current.id,
        userId: user.id,
        mode,
      });
      current.status = "failed";
      current.lastError = msg;
      current.updatedAt = new Date().toISOString();
      current = upsertItem(current);
      return { item: current, deduplicated: false, error: msg };
    }
  }

  // Step B: Write/upsert index row in Google Sheet (or simulated index in Demo mode)
  try {
    if (simulateFailure === "sheet") {
      throw new Error("Simulated Google Sheet index write failure");
    }

    if (mode === "google") {
      const sheetPayload: CaptureItem = { ...current, status: "saved" };
      const rowNum = await upsertItemInGoogleSheet(user, sheetPayload);
      current.sheetRowNumber = rowNum;
      // Clean up temporary local staging file once safely stored in Drive + Sheet
      if (current.localFileName) {
        deleteDemoFile(user.id, current.localFileName);
        current.localFileName = null;
      }
    } else {
      const all = listItems(user.id);
      current.sheetRowNumber = current.sheetRowNumber ?? all.length + 1;
    }

    current.status = "saved";
    current.lastError = null;
    current.updatedAt = new Date().toISOString();
    current = upsertItem(current);
    logInfo("capture.saved", {
      itemId: current.id,
      userId: user.id,
      type: current.type,
      mode,
    });
    return { item: current, deduplicated: false };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Index write failed";
    logError("capture.sheet_write_failed", err, {
      itemId: current.id,
      userId: user.id,
      mode,
      hasDriveFile: Boolean(current.driveFileId),
    });
    current.status = current.driveFileId ? "partial_drive_only" : "failed";
    current.lastError = msg;
    current.updatedAt = new Date().toISOString();
    current = upsertItem(current);
    return { item: current, deduplicated: false, error: msg };
  }
}

export async function syncMetadataToIndex(
  user: UserAccount,
  item: CaptureItem
): Promise<CaptureItem> {
  if (getStorageMode() === "google" && item.status === "saved") {
    try {
      const rowNum = await upsertItemInGoogleSheet(user, item);
      if (rowNum !== item.sheetRowNumber) {
        return upsertItem({
          ...item,
          sheetRowNumber: rowNum,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (err) {
      logError("capture.sheet_metadata_sync_failed", err, {
        itemId: item.id,
        userId: user.id,
      });
    }
  }
  return item;
}

export async function loadOriginalFileBytes(
  user: UserAccount,
  item: CaptureItem
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (item.localFileName) {
    const buf = readDemoFile(user.id, item.localFileName);
    if (buf) {
      return { buffer: buf, mimeType: item.mimeType || "image/png" };
    }
  }

  if (getStorageMode() === "google" && item.driveFileId) {
    const downloaded = await downloadFileFromGoogleDrive(
      user.id,
      item.driveFileId
    );
    return {
      buffer: downloaded.buffer,
      mimeType: item.mimeType || downloaded.contentType,
    };
  }

  return null;
}
