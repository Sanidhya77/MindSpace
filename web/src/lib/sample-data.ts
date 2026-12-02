import zlib from "node:zlib";
import crypto from "node:crypto";
import { listItems, upsertItem } from "./db";
import { writeDemoFile } from "./storage/demo";

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

/**
 * Generates a crisp valid PNG image buffer without native dependencies.
 * Used for Demo Mode sample screenshots and tests.
 */
export function createSamplePngBuffer(
  width = 320,
  height = 200,
  accent: [number, number, number] = [232, 93, 4]
): Buffer {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const px = rowStart + 1 + x * 4;
      // Warm dark slate backdrop with mountain ridge silhouette and accent card header
      let r = 24;
      let g = 26;
      let b = 32;

      // Header bar
      if (y >= 16 && y <= 46 && x >= 16 && x <= width - 16) {
        r = accent[0];
        g = accent[1];
        b = accent[2];
      } else if (y > 60 && y < height - 20 && x >= 16 && x <= width - 16) {
        // Inner card area
        const ridge = 135 - Math.abs(x - width / 2) * 0.35 + Math.sin(x * 0.08) * 10;
        if (y > ridge) {
          r = 46;
          g = 62;
          b = 58;
        } else {
          r = 35;
          g = 38;
          b = 46;
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export function seedDemoUserIfEmpty(userId: string) {
  const existing = listItems(userId);
  if (existing.length > 0) return;

  const now = Date.now();
  if (userId === "demo-alex") {
    const imgId = crypto.randomUUID();
    const png = createSamplePngBuffer(360, 220, [232, 93, 4]);
    const fileName = writeDemoFile(userId, imgId, "png", png);

    upsertItem({
      id: imgId,
      userId,
      captureTime: new Date(now - 1000 * 60 * 45).toISOString(),
      type: "image",
      title: "Himachal Bus & Trek Packing Screenshot",
      sourceUrl: "",
      userNote: "Captured from Instagram reel — check waterproof boots and Manali overnight bus.",
      rawText: "",
      tags: ["travel", "packing", "himachal"],
      driveFileId: `demo-drive-${imgId.slice(0, 8)}`,
      driveWebViewLink: `/api/items/${imgId}/file`,
      localFileName: fileName,
      mimeType: "image/png",
      fileSize: png.length,
      status: "saved",
      lastError: null,
      extractedText: "",
      aiSummary: "",
      aiStatus: "disabled",
      aiError: null,
      sourceApp: "sample",
      storageMode: "demo",
      sheetRowNumber: 2,
      createdAt: new Date(now - 1000 * 60 * 45).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 45).toISOString(),
    });

    const linkId = crypto.randomUUID();
    upsertItem({
      id: linkId,
      userId,
      captureTime: new Date(now - 1000 * 60 * 140).toISOString(),
      type: "link",
      title: "Instagram · Minimalist Desk & Docking Workflow",
      sourceUrl: "https://www.instagram.com/p/C_demo_desk_setup/",
      userNote: "Saved via Android Sharesheet while browsing Instagram.",
      rawText: "https://www.instagram.com/p/C_demo_desk_setup/",
      tags: ["desk", "inspiration", "instagram"],
      driveFileId: null,
      driveWebViewLink: null,
      localFileName: null,
      mimeType: null,
      fileSize: null,
      status: "saved",
      lastError: null,
      extractedText: "",
      aiSummary: "",
      aiStatus: "disabled",
      aiError: null,
      sourceApp: "sample",
      storageMode: "demo",
      sheetRowNumber: 3,
      createdAt: new Date(now - 1000 * 60 * 140).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 140).toISOString(),
    });

    const textId = crypto.randomUUID();
    upsertItem({
      id: textId,
      userId,
      captureTime: new Date(now - 1000 * 60 * 320).toISOString(),
      type: "text",
      title: "Quick recipe note: Crispy chili garlic tofu",
      sourceUrl: "",
      userNote: "Try this on Saturday",
      rawText: "Press firm tofu 20m, toss with cornstarch + 1 tbsp soy sauce, air-fry 18m at 200C, glaze with chili crisp + honey.",
      tags: ["cooking", "recipe"],
      driveFileId: null,
      driveWebViewLink: null,
      localFileName: null,
      mimeType: "text/plain",
      fileSize: null,
      status: "saved",
      lastError: null,
      extractedText: "",
      aiSummary: "",
      aiStatus: "disabled",
      aiError: null,
      sourceApp: "sample",
      storageMode: "demo",
      sheetRowNumber: 4,
      createdAt: new Date(now - 1000 * 60 * 320).toISOString(),
      updatedAt: new Date(now - 1000 * 60 * 320).toISOString(),
    });
  }
}
