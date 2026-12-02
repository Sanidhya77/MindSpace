import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createSessionCookieValue } from "../src/lib/auth";
import { resetDbForTests, saveOAuthTokens, upsertUser } from "../src/lib/db";
import { POST as createItem } from "../src/app/api/items/route";
import { POST as retryItem } from "../src/app/api/items/[id]/retry/route";
import { createSamplePngBuffer } from "../src/lib/sample-data";

interface FakeDriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  appProperties?: Record<string, string>;
}

let tempDir: string;
const originalFetch = globalThis.fetch;

describe("Google Drive & Sheet Index Sync (Simulated Google API)", () => {
  let driveFiles: FakeDriveFile[] = [];
  let driveUploadCount = 0;
  let sheetRows: string[][] = [];
  let cookie = "";

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "mindspace-google-test-"));
    process.env.SAVELATER_DATA_DIR = tempDir;
    process.env.SAVELATER_DEMO_MODE = "false";
    process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
    process.env.GOOGLE_CLIENT_SECRET = "test-google-client-secret";
    process.env.AUTH_SECRET = "test-google-sync-secret";

    const user = upsertUser({
      id: "google:user-101",
      email: "tester@gmail.com",
      name: "Google Tester",
      mode: "google",
    });
    saveOAuthTokens(user.id, {
      accessToken: "fake-access-token",
      refreshToken: "fake-refresh-token",
      expiresAt: Date.now() + 3600_000,
    });
    cookie = `savelater_session=${createSessionCookieValue(user.id, "google")}`;
  });

  beforeEach(() => {
    driveFiles = [];
    driveUploadCount = 0;
    sheetRows = [];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method || "GET").toUpperCase();

      // Drive search / get / create
      if (url.startsWith("https://www.googleapis.com/drive/v3/files")) {
        if (method === "GET") {
          const parsed = new URL(url);
          const q = parsed.searchParams.get("q") || "";
          if (q.includes("mimeType='application/vnd.google-apps.folder'")) {
            const matches = driveFiles.filter(
              (f) => f.name === "MindSpace" && f.mimeType === "application/vnd.google-apps.folder"
            );
            return new Response(JSON.stringify({ files: matches }), { status: 200 });
          }
          if (q.includes("mimeType='application/vnd.google-apps.spreadsheet'")) {
            const matches = driveFiles.filter(
              (f) =>
                f.name === "MindSpace Index" &&
                f.mimeType === "application/vnd.google-apps.spreadsheet"
            );
            return new Response(JSON.stringify({ files: matches }), { status: 200 });
          }
          const appPropMatch = q.match(/value='([^']+)'/);
          if (appPropMatch) {
            const itemId = appPropMatch[1];
            const matches = driveFiles.filter(
              (f) => f.appProperties?.mindSpaceItemId === itemId
            );
            return new Response(JSON.stringify({ files: matches }), { status: 200 });
          }
          const singleId = parsed.pathname.split("/").pop() || "";
          const found = driveFiles.find((f) => f.id === singleId);
          return found
            ? new Response(JSON.stringify({ id: found.id, trashed: false }), { status: 200 })
            : new Response("Not found", { status: 404 });
        }

        if (method === "POST") {
          const body = JSON.parse(String(init?.body || "{}")) as {
            name: string;
            mimeType: string;
            parents?: string[];
          };
          const created: FakeDriveFile = {
            id: `gdrive-${driveFiles.length + 1}`,
            name: body.name,
            mimeType: body.mimeType,
            parents: body.parents || [],
          };
          driveFiles.push(created);
          return new Response(JSON.stringify({ id: created.id }), { status: 200 });
        }
      }

      // Drive multipart file upload
      if (url.startsWith("https://www.googleapis.com/upload/drive/v3/files")) {
        driveUploadCount += 1;
        const rawBody = Buffer.isBuffer(init?.body)
          ? init.body.toString("utf8")
          : String(init?.body || "");
        const itemMatch = rawBody.match(/"mindSpaceItemId"\s*:\s*"([^"]+)"/);
        const itemId = itemMatch ? itemMatch[1] : "";
        const created: FakeDriveFile = {
          id: `gdrive-file-${driveUploadCount}`,
          name: `MindSpace_${itemId.slice(0, 8)}.png`,
          mimeType: "image/png",
          parents: ["gdrive-1"],
          appProperties: { mindSpaceItemId: itemId },
        };
        driveFiles.push(created);
        return new Response(
          JSON.stringify({
            id: created.id,
            webViewLink: `https://drive.google.com/file/d/${created.id}/view`,
          }),
          { status: 200 }
        );
      }

      // Sheets values API
      if (url.startsWith("https://sheets.googleapis.com/v4/spreadsheets/")) {
        const parsed = new URL(url);
        if (method === "GET" && parsed.pathname.endsWith("/values/A:A")) {
          return new Response(
            JSON.stringify({ values: sheetRows.map((r) => [r[0] || ""]) }),
            { status: 200 }
          );
        }
        if (method === "PUT" && parsed.pathname.includes("/values/A1:M1")) {
          const body = JSON.parse(String(init?.body || "{}")) as { values: string[][] };
          sheetRows[0] = body.values[0];
          return new Response(JSON.stringify({ updatedRows: 1 }), { status: 200 });
        }
        if (method === "POST" && parsed.pathname.includes(":append")) {
          const body = JSON.parse(String(init?.body || "{}")) as { values: string[][] };
          sheetRows.push(body.values[0]);
          const rowNum = sheetRows.length;
          return new Response(
            JSON.stringify({ updates: { updatedRange: `Sheet1!A${rowNum}:M${rowNum}` } }),
            { status: 200 }
          );
        }
        if (method === "PUT") {
          const body = JSON.parse(String(init?.body || "{}")) as { values: string[][] };
          const rangePart = parsed.pathname.split("/values/")[1] || "A2:M2";
          const rowMatch = rangePart.match(/A(\d+):/);
          const rowIdx = rowMatch ? Number(rowMatch[1]) - 1 : 1;
          sheetRows[rowIdx] = body.values[0];
          return new Response(JSON.stringify({ updatedRows: 1 }), { status: 200 });
        }
      }

      throw new Error(`Unexpected fetch in Google sync test: ${method} ${url}`);
    }) as typeof fetch;
  });

  afterAll(() => {
    globalThis.fetch = originalFetch;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
    process.env.SAVELATER_DEMO_MODE = "true";
    resetDbForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("records Saved in Google Sheet, preserves full text content, and leaves 1 Drive file + 1 row on retry after Sheet failure", async () => {
    // 1. Shared text capture preserves full multi-line content and records "Saved" in Sheet
    const fullText =
      "Kullu & Naggar itinerary:\nDay 1: Arrive Bhuntar, check wooden homestay\nDay 2: Bijli Mahadev trek & local trout";
    const textRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: fullText,
          userNote: "Trip plan",
          sourceApp: "android-share",
        }),
      })
    );
    expect(textRes.status).toBe(201);

    const headers = sheetRows[0];
    expect(headers).toContain("status");
    expect(headers).toContain("rawText");
    const statusCol = headers.indexOf("status");
    const rawTextCol = headers.indexOf("rawText");
    expect(sheetRows[1][statusCol]).toBe("Saved");
    expect(sheetRows[1][rawTextCol]).toBe(fullText);

    // Confirm Drive folder and Sheet names are MindSpace & MindSpace Index
    expect(driveFiles.some((f) => f.name === "MindSpace")).toBe(true);
    expect(driveFiles.some((f) => f.name === "MindSpace Index")).toBe(true);

    // 2. Screenshot upload where Sheet write fails after Drive upload succeeds
    const shotId = crypto.randomUUID();
    const fd = new FormData();
    fd.append("id", shotId);
    fd.append(
      "file",
      new File([new Uint8Array(createSamplePngBuffer())], "shot.png", {
        type: "image/png",
      })
    );
    fd.append("userNote", "Instagram screenshot");

    const failRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "x-simulate-failure": "sheet" },
        body: fd,
      })
    );
    expect(failRes.status).toBe(502);
    expect(driveUploadCount).toBe(1);
    expect(sheetRows.filter((r) => r[0] === shotId)).toHaveLength(0);

    // 3. Retry after Sheet write failure -> must NOT re-upload Drive file, writes 1 Sheet row with "Saved"
    const retryRes = await retryItem(
      new Request(`http://localhost:3000/api/items/${shotId}/retry`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: shotId }) }
    );
    expect(retryRes.status).toBe(200);
    expect(driveUploadCount).toBe(1);
    const matchingRows = sheetRows.filter((r) => r[0] === shotId);
    expect(matchingRows).toHaveLength(1);
    expect(matchingRows[0][statusCol]).toBe("Saved");
  });
});
