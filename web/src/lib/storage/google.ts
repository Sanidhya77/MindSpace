import crypto from "node:crypto";
import { getOAuthTokens, saveOAuthTokens, updateUserSettings } from "../db";
import { logInfo } from "../logger";
import type { CaptureItem, UserAccount } from "../types";

const SHEET_HEADERS = [
  "itemId",
  "captureTime",
  "type",
  "title",
  "sourceUrl",
  "userNote",
  "tags",
  "driveFileId",
  "status",
  "rawText",
  "extractedText",
  "aiSummary",
  "mimeType",
];

function itemToSheetRow(item: CaptureItem): string[] {
  return [
    item.id,
    item.captureTime,
    item.type,
    item.title,
    item.sourceUrl,
    item.userNote,
    item.tags.join(", "),
    item.driveFileId || "",
    item.status === "saved" ? "Saved" : item.status,
    item.rawText,
    item.extractedText,
    item.aiSummary,
    item.mimeType || "",
  ];
}

export async function getValidGoogleAccessToken(userId: string): Promise<string> {
  const tokens = getOAuthTokens(userId);
  if (!tokens) {
    throw new Error("Google OAuth tokens not found for account; please sign in again.");
  }

  if (Date.now() < tokens.expiresAt - 60_000) {
    return tokens.accessToken;
  }

  if (!tokens.refreshToken) {
    throw new Error("Google access token expired and no refresh token is stored.");
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new Error("Google OAuth client credentials are missing on server.");
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: tokens.refreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });

  if (!res.ok) {
    throw new Error(`Google token refresh failed (${res.status})`);
  }

  const json = (await res.json()) as {
    access_token: string;
    expires_in: number;
    scope?: string;
  };

  saveOAuthTokens(userId, {
    accessToken: json.access_token,
    refreshToken: tokens.refreshToken,
    expiresAt: Date.now() + (json.expires_in || 3600) * 1000,
    scope: json.scope ?? tokens.scope,
  });

  logInfo("google.token.refreshed", { userId });
  return json.access_token;
}

async function ensureSaveLaterFolder(
  accessToken: string,
  user: UserAccount
): Promise<string> {
  if (user.driveFolderId) {
    // Verify it wasn't trashed
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(user.driveFolderId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (check.ok) {
      const data = (await check.json()) as { id: string; trashed?: boolean };
      if (!data.trashed) return data.id;
    }
  }

  const q =
    "name='MindSpace' and mimeType='application/vnd.google-apps.folder' and trashed=false";
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (searchRes.ok) {
    const list = (await searchRes.json()) as { files?: { id: string }[] };
    if (list.files && list.files.length > 0) {
      const folderId = list.files[0].id;
      updateUserSettings(user.id, { driveFolderId: folderId });
      return folderId;
    }
  }

  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "MindSpace",
        mimeType: "application/vnd.google-apps.folder",
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(`Failed to create MindSpace Drive folder (${createRes.status})`);
  }

  const created = (await createRes.json()) as { id: string };
  updateUserSettings(user.id, { driveFolderId: created.id });
  logInfo("google.drive.folder_created", { userId: user.id });
  return created.id;
}

async function ensureSaveLaterSheet(
  accessToken: string,
  user: UserAccount,
  folderId: string
): Promise<string> {
  if (user.driveSheetId) {
    const check = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(user.driveSheetId)}?fields=id,trashed`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (check.ok) {
      const data = (await check.json()) as { id: string; trashed?: boolean };
      if (!data.trashed) return data.id;
    }
  }

  const q = `name='MindSpace Index' and mimeType='application/vnd.google-apps.spreadsheet' and '${folderId}' in parents and trashed=false`;
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );

  if (searchRes.ok) {
    const list = (await searchRes.json()) as { files?: { id: string }[] };
    if (list.files && list.files.length > 0) {
      const sheetId = list.files[0].id;
      updateUserSettings(user.id, { driveSheetId: sheetId });
      return sheetId;
    }
  }

  const createRes = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        name: "MindSpace Index",
        mimeType: "application/vnd.google-apps.spreadsheet",
        parents: [folderId],
      }),
    }
  );

  if (!createRes.ok) {
    throw new Error(`Failed to create MindSpace Index sheet (${createRes.status})`);
  }

  const created = (await createRes.json()) as { id: string };

  const headerRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(created.id)}/values/A1:M1?valueInputOption=RAW`,
    {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
    }
  );

  if (!headerRes.ok) {
    throw new Error(`Failed to initialize Google Sheet header (${headerRes.status})`);
  }

  updateUserSettings(user.id, { driveSheetId: created.id });
  logInfo("google.sheet.created", { userId: user.id });
  return created.id;
}

export async function uploadFileToGoogleDrive(
  user: UserAccount,
  item: CaptureItem,
  fileBuffer: Buffer,
  fileName: string,
  mimeType: string
): Promise<{ driveFileId: string; webViewLink: string }> {
  const accessToken = await getValidGoogleAccessToken(user.id);
  const folderId = await ensureSaveLaterFolder(accessToken, user);

  // Idempotency check in Drive folder via appProperties
  const existingQuery = `'${folderId}' in parents and appProperties has { key='mindSpaceItemId' and value='${item.id}' } and trashed=false`;
  const existingRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(existingQuery)}&fields=files(id,webViewLink)`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (existingRes.ok) {
    const existingData = (await existingRes.json()) as {
      files?: { id: string; webViewLink?: string }[];
    };
    if (existingData.files && existingData.files.length > 0) {
      const f = existingData.files[0];
      return {
        driveFileId: f.id,
        webViewLink:
          f.webViewLink || `https://drive.google.com/file/d/${f.id}/view`,
      };
    }
  }

  const boundary = `mindspace_${crypto.randomUUID().replace(/-/g, "")}`;
  const metadata = JSON.stringify({
    name: fileName,
    parents: [folderId],
    appProperties: {
      mindSpaceItemId: item.id,
    },
  });

  const part1 = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
    "utf8"
  );
  const part2 = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([part1, fileBuffer, part2]);

  const uploadRes = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );

  if (!uploadRes.ok) {
    throw new Error(`Google Drive upload failed (${uploadRes.status})`);
  }

  const uploaded = (await uploadRes.json()) as {
    id: string;
    webViewLink?: string;
  };

  return {
    driveFileId: uploaded.id,
    webViewLink:
      uploaded.webViewLink ||
      `https://drive.google.com/file/d/${uploaded.id}/view`,
  };
}

export async function upsertItemInGoogleSheet(
  user: UserAccount,
  item: CaptureItem
): Promise<number> {
  const accessToken = await getValidGoogleAccessToken(user.id);
  const folderId = await ensureSaveLaterFolder(accessToken, user);
  const sheetId = await ensureSaveLaterSheet(accessToken, user, folderId);

  let rowNumber = item.sheetRowNumber;

  if (!rowNumber) {
    // Check column A to avoid duplicate rows on retry
    const colARes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/A:A`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (colARes.ok) {
      const colData = (await colARes.json()) as { values?: string[][] };
      const rows = colData.values || [];
      const foundIdx = rows.findIndex((r) => r[0] === item.id);
      if (foundIdx >= 0) {
        rowNumber = foundIdx + 1;
      }
    }
  }

  const rowValues = [itemToSheetRow(item)];

  if (rowNumber) {
    const updateRes = await fetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/A${rowNumber}:M${rowNumber}?valueInputOption=RAW`,
      {
        method: "PUT",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ values: rowValues }),
      }
    );
    if (!updateRes.ok) {
      throw new Error(`Google Sheet row update failed (${updateRes.status})`);
    }
    return rowNumber;
  }

  const appendRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/A:M:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ values: rowValues }),
    }
  );

  if (!appendRes.ok) {
    throw new Error(`Google Sheet append failed (${appendRes.status})`);
  }

  const appendJson = (await appendRes.json()) as {
    updates?: { updatedRange?: string };
  };
  const range = appendJson.updates?.updatedRange || "";
  const match = range.match(/!A(\d+):/);
  return match ? Number(match[1]) : 2;
}

export async function downloadFileFromGoogleDrive(
  userId: string,
  driveFileId: string
): Promise<{ buffer: Buffer; contentType: string }> {
  const accessToken = await getValidGoogleAccessToken(userId);
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(`Google Drive download failed (${res.status})`);
  }
  const arr = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arr),
    contentType: res.headers.get("content-type") || "application/octet-stream",
  };
}
