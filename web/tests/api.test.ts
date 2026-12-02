import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { POST as demoLoginPost } from "../src/app/api/auth/demo/route";
import {
  GET as getItems,
  POST as createItem,
} from "../src/app/api/items/route";
import {
  GET as getItem,
  PATCH as patchItem,
} from "../src/app/api/items/[id]/route";
import { GET as getItemFile } from "../src/app/api/items/[id]/file/route";
import { POST as retryItem } from "../src/app/api/items/[id]/retry/route";
import { POST as analyzeItem } from "../src/app/api/items/[id]/analyze/route";
import { POST as pairPost } from "../src/app/api/mobile/pair/route";
import { POST as exchangePost } from "../src/app/api/mobile/exchange/route";
import { PATCH as patchSettings } from "../src/app/api/settings/route";
import { resetDbForTests } from "../src/lib/db";
import { createSamplePngBuffer } from "../src/lib/sample-data";
import { setAiProvider } from "../src/lib/ai";
import { GeminiAiProvider } from "../src/lib/ai/gemini";
import type { AiProvider } from "../src/lib/ai/types";

let tempDir: string;

function extractSessionCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") || "";
  const match = setCookie.match(/savelater_session=([^;]+)/);
  if (!match) throw new Error("Missing savelater_session cookie");
  return `savelater_session=${match[1]}`;
}

async function loginDemoCookie(accountId: "demo-alex" | "demo-sam"): Promise<string> {
  const req = new Request("http://localhost:3000/api/auth/demo", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ accountId }),
  });
  const res = await demoLoginPost(req);
  expect(res.status).toBe(200);
  return extractSessionCookie(res);
}

describe("SaveLater API & Storage Verification (Demo Mode)", () => {
  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "savelater-test-"));
    process.env.SAVELATER_DATA_DIR = tempDir;
    process.env.SAVELATER_DEMO_MODE = "true";
    process.env.AUTH_SECRET = "test-secret-key-for-vitest";
  });

  beforeEach(() => {
    setAiProvider(new GeminiAiProvider());
    delete process.env.GEMINI_API_KEY;
  });

  afterAll(() => {
    resetDbForTests();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it("1. Sharing an image creates a single inbox item even if retried with the same client ID", async () => {
    const cookie = await loginDemoCookie("demo-alex");
    const stableId = crypto.randomUUID();
    const pngBytes = createSamplePngBuffer(200, 120);

    const buildForm = () => {
      const fd = new FormData();
      fd.append("id", stableId);
      fd.append(
        "file",
        new File([new Uint8Array(pngBytes)], "instagram-shot.png", {
          type: "image/png",
        })
      );
      fd.append("userNote", "Instagram travel screenshot");
      fd.append("sourceApp", "android-share");
      return fd;
    };

    const firstRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie },
        body: buildForm(),
      })
    );
    expect(firstRes.status).toBe(201);
    const firstJson = (await firstRes.json()) as {
      item: { id: string; driveFileId: string; status: string };
      deduplicated: boolean;
    };
    expect(firstJson.item.id).toBe(stableId);
    expect(firstJson.item.status).toBe("saved");
    expect(firstJson.item.driveFileId).toBeTruthy();
    expect(firstJson.deduplicated).toBe(false);

    // Retry the exact same capture request
    const retryRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie },
        body: buildForm(),
      })
    );
    expect(retryRes.status).toBe(200);
    const retryJson = (await retryRes.json()) as {
      item: { id: string; driveFileId: string };
      deduplicated: boolean;
    };
    expect(retryJson.deduplicated).toBe(true);
    expect(retryJson.item.driveFileId).toBe(firstJson.item.driveFileId);

    const listRes = await getItems(
      new Request("http://localhost:3000/api/items", { headers: { cookie } })
    );
    const listJson = (await listRes.json()) as { items: Array<{ id: string }> };
    const matches = listJson.items.filter((i) => i.id === stableId);
    expect(matches).toHaveLength(1);
  });

  it("2. Sharing a URL saves the link and sharing text preserves the text", async () => {
    const cookie = await loginDemoCookie("demo-alex");

    const urlRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: "https://www.instagram.com/reel/C99exampleReel/",
          userNote: "Reel to watch later",
          sourceApp: "android-share",
        }),
      })
    );
    expect(urlRes.status).toBe(201);
    const urlJson = (await urlRes.json()) as {
      item: { id: string; type: string; sourceUrl: string };
    };
    expect(urlJson.item.type).toBe("link");
    expect(urlJson.item.sourceUrl).toBe(
      "https://www.instagram.com/reel/C99exampleReel/"
    );

    const longText =
      "Gear list: 40L backpack, rain cover, fleece jacket, headlamp, ORS packets.";
    const textRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          rawText: longText,
          sourceApp: "android-share",
        }),
      })
    );
    expect(textRes.status).toBe(201);
    const textJson = (await textRes.json()) as {
      item: { id: string; type: string; rawText: string };
    };
    expect(textJson.item.type).toBe("text");
    expect(textJson.item.rawText).toBe(longText);
  });

  it("3. A paired Android device + another browser on the same account can retrieve captures, while another account cannot", async () => {
    const alexCookieBrowser1 = await loginDemoCookie("demo-alex");
    const alexCookieBrowser2 = await loginDemoCookie("demo-alex");
    const samCookie = await loginDemoCookie("demo-sam");

    // Pair an Android device to Alex using PKCE
    const verifier = "verifier-secret-random-string-123456";
    const challenge = crypto
      .createHash("sha256")
      .update(verifier)
      .digest("base64url");

    const pairRes = await pairPost(
      new Request("http://localhost:3000/api/mobile/pair", {
        method: "POST",
        headers: { cookie: alexCookieBrowser1, "Content-Type": "application/json" },
        body: JSON.stringify({
          deviceName: "Samsung Galaxy Test",
          codeChallenge: challenge,
        }),
      })
    );
    expect(pairRes.status).toBe(200);
    const pairJson = (await pairRes.json()) as { code: string };

    const exchangeRes = await exchangePost(
      new Request("http://localhost:3000/api/mobile/exchange", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: pairJson.code,
          codeVerifier: verifier,
          deviceName: "Samsung Galaxy Test",
        }),
      })
    );
    expect(exchangeRes.status).toBe(200);
    const exchangeJson = (await exchangeRes.json()) as { token: string };
    expect(exchangeJson.token).toMatch(/^sl_/);

    // Upload from Android bearer token
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(createSamplePngBuffer())], "phone.png", {
        type: "image/png",
      })
    );
    fd.append("userNote", "Alex private screenshot");
    const uploadRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { Authorization: `Bearer ${exchangeJson.token}` },
        body: fd,
      })
    );
    expect(uploadRes.status).toBe(201);
    const uploadJson = (await uploadRes.json()) as { item: { id: string } };
    const itemId = uploadJson.item.id;

    // Retrievable from another browser signed in as Alex
    const alexGet = await getItem(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        headers: { cookie: alexCookieBrowser2 },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(alexGet.status).toBe(200);

    // Another account (Sam) CANNOT list, read, download file, or patch it
    const samGet = await getItem(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        headers: { cookie: samCookie },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(samGet.status).toBe(404);

    const samFile = await getItemFile(
      new Request(`http://localhost:3000/api/items/${itemId}/file`, {
        headers: { cookie: samCookie },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(samFile.status).toBe(404);

    const samPatch = await patchItem(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        method: "PATCH",
        headers: { cookie: samCookie, "Content-Type": "application/json" },
        body: JSON.stringify({ userNote: "hijack" }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(samPatch.status).toBe(404);

    // Unauthenticated request blocked
    const anonGet = await getItem(
      new Request(`http://localhost:3000/api/items/${itemId}`),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(anonGet.status).toBe(401);
  });

  it("4. Search works with AI disabled, and when AI is configured + opted-in, screenshot text is searchable (Kullu)", async () => {
    const cookie = await loginDemoCookie("demo-sam");

    // Save a text note & search without AI
    await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          title: "Window shortcut ideas",
          userNote: "Add quick dock panel later",
          tags: ["windows", "productivity"],
        }),
      })
    );

    const noAiSearch = await getItems(
      new Request("http://localhost:3000/api/items?q=productivity", {
        headers: { cookie },
      })
    );
    const noAiJson = (await noAiSearch.json()) as {
      items: Array<{ title: string }>;
    };
    expect(noAiJson.items.some((i) => i.title === "Window shortcut ideas")).toBe(
      true
    );

    // Save a screenshot with NO title, NO note, and NO tags
    const fd = new FormData();
    fd.append(
      "file",
      new File([new Uint8Array(createSamplePngBuffer())], "trek.png", {
        type: "image/png",
      })
    );
    const shotRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie },
        body: fd,
      })
    );
    expect(shotRes.status).toBe(201);
    const shotJson = (await shotRes.json()) as {
      item: { id: string; aiStatus: string };
    };
    // AI is disabled by default (opt-in required)
    expect(shotJson.item.aiStatus).toBe("disabled");

    // Opt in to AI and configure a stubbed Gemini provider
    const optInRes = await patchSettings(
      new Request("http://localhost:3000/api/settings", {
        method: "PATCH",
        headers: { cookie, "Content-Type": "application/json" },
        body: JSON.stringify({ aiOptIn: true }),
      })
    );
    expect(optInRes.status).toBe(200);

    // Missing key leaves original safe and marks aiStatus failed
    const missingKeyAnalyze = await analyzeItem(
      new Request(`http://localhost:3000/api/items/${shotJson.item.id}/analyze`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: shotJson.item.id }) }
    );
    expect(missingKeyAnalyze.status).toBe(200);
    const missingKeyJson = (await missingKeyAnalyze.json()) as {
      item: { status: string; aiStatus: string };
    };
    expect(missingKeyJson.item.status).toBe("saved");
    expect(missingKeyJson.item.aiStatus).toBe("failed");

    // Now configure an AI provider returning extracted OCR text mentioning Kullu
    const mockGeminiProvider: AiProvider = {
      name: "gemini-test",
      isConfigured: () => true,
      async analyze() {
        return {
          extractedText: "Bhrigu Lake & Hampta Trek near Kullu, Himachal Pradesh",
          suggestedTitle: "Bhrigu Lake Trek near Kullu",
          summary: "Screenshot showing trek itinerary starting near Kullu.",
          suggestedTags: ["trek", "himachal"],
        };
      },
    };
    setAiProvider(mockGeminiProvider);

    const analyzeRes = await analyzeItem(
      new Request(`http://localhost:3000/api/items/${shotJson.item.id}/analyze`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: shotJson.item.id }) }
    );
    expect(analyzeRes.status).toBe(200);

    const kulluSearch = await getItems(
      new Request("http://localhost:3000/api/items?q=Kullu", {
        headers: { cookie },
      })
    );
    const kulluJson = (await kulluSearch.json()) as {
      items: Array<{ id: string; extractedText: string }>;
    };
    expect(kulluJson.items.some((i) => i.id === shotJson.item.id)).toBe(true);
  });

  it("5. Simulated upload and Google Sheet failures leave the item recoverable without creating duplicates", async () => {
    const cookie = await loginDemoCookie("demo-sam");
    const itemId = crypto.randomUUID();
    const pngBytes = createSamplePngBuffer();

    // 5a. Simulate Drive upload failure
    const fdDrive = new FormData();
    fdDrive.append("id", itemId);
    fdDrive.append(
      "file",
      new File([new Uint8Array(pngBytes)], "fail-drive.png", {
        type: "image/png",
      })
    );
    fdDrive.append("userNote", "Recovery test");

    const driveFailRes = await createItem(
      new Request("http://localhost:3000/api/items", {
        method: "POST",
        headers: { cookie, "x-simulate-failure": "drive" },
        body: fdDrive,
      })
    );
    expect(driveFailRes.status).toBe(502);
    const driveFailJson = (await driveFailRes.json()) as {
      item: { id: string; status: string; driveFileId: string | null };
      recoverable: boolean;
    };
    expect(driveFailJson.recoverable).toBe(true);
    expect(driveFailJson.item.status).toBe("failed");
    expect(driveFailJson.item.driveFileId).toBeNull();

    // 5b. Retry upload, this time simulate Sheet index write failure after Drive succeeds
    const sheetFailRes = await retryItem(
      new Request(`http://localhost:3000/api/items/${itemId}/retry`, {
        method: "POST",
        headers: { cookie, "x-simulate-failure": "sheet" },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(sheetFailRes.status).toBe(502);
    const sheetFailJson = (await sheetFailRes.json()) as {
      item: { id: string; status: string; driveFileId: string | null };
    };
    expect(sheetFailJson.item.status).toBe("partial_drive_only");
    expect(sheetFailJson.item.driveFileId).toBeTruthy();
    const driveIdAfterStepA = sheetFailJson.item.driveFileId;

    // 5c. Retry again with no simulated failure -> finishes the same save cleanly
    const recoverRes = await retryItem(
      new Request(`http://localhost:3000/api/items/${itemId}/retry`, {
        method: "POST",
        headers: { cookie },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(recoverRes.status).toBe(200);
    const recoverJson = (await recoverRes.json()) as {
      item: { id: string; status: string; driveFileId: string | null };
    };
    expect(recoverJson.item.status).toBe("saved");
    expect(recoverJson.item.driveFileId).toBe(driveIdAfterStepA);

    const listRes = await getItems(
      new Request("http://localhost:3000/api/items", { headers: { cookie } })
    );
    const listJson = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listJson.items.filter((i) => i.id === itemId)).toHaveLength(1);
  });
});
