export type ItemType = "image" | "link" | "text";

export type ItemStatus =
  | "queued"
  | "partial_drive_only"
  | "failed"
  | "saved";

export type AiStatus = "disabled" | "pending" | "completed" | "failed";

export type StorageMode = "demo" | "google";

export interface CaptureItem {
  id: string;
  userId: string;
  captureTime: string;
  type: ItemType;
  title: string;
  sourceUrl: string;
  userNote: string;
  rawText: string;
  tags: string[];
  driveFileId: string | null;
  driveWebViewLink: string | null;
  localFileName: string | null;
  mimeType: string | null;
  fileSize: number | null;
  status: ItemStatus;
  lastError: string | null;
  extractedText: string;
  aiSummary: string;
  aiStatus: AiStatus;
  aiError: string | null;
  sourceApp: string | null;
  storageMode: StorageMode;
  sheetRowNumber: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface UserAccount {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  mode: StorageMode;
  aiOptIn: boolean;
  driveFolderId: string | null;
  driveSheetId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PairedDevice {
  id: string;
  userId: string;
  deviceName: string;
  createdAt: string;
  lastUsedAt: string | null;
}

export interface CreateCaptureInput {
  id?: string;
  type?: ItemType;
  title?: string;
  sourceUrl?: string;
  userNote?: string;
  rawText?: string;
  tags?: string[];
  sourceApp?: string;
  captureTime?: string;
  fileBuffer?: Buffer;
  fileName?: string;
  mimeType?: string;
  simulateFailure?: "drive" | "sheet" | null;
}

export interface SearchFilters {
  q?: string;
  type?: ItemType | "all";
  status?: ItemStatus | "all";
}

export interface PublicConfigInfo {
  storageMode: StorageMode;
  googleConfigured: boolean;
  geminiConfigured: boolean;
  geminiModel: string;
}
