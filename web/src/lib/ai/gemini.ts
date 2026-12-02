import { getGeminiModel, isGeminiConfigured } from "../config";
import type { CaptureItem } from "../types";
import type { AiAnalysisResult, AiProvider } from "./types";

const GEMINI_SYSTEM_PROMPT = `You are MindSpace's capture organizer.
Given a user-saved screenshot, link, or text note, extract structured metadata to help the user find it later.
Rules:
1. Extract ALL visible, readable text from images verbatim into "extractedText" (preserve place names, usernames, headings, prices, dates, etc.). For non-image items, return "" for "extractedText".
2. Suggest a concise, descriptive "suggestedTitle" (max 70 chars).
3. Write a 1-2 sentence "summary" of what this capture is about.
4. Suggest 2 to 5 short lowercase "suggestedTags" (single words or short hyphenated phrases, no # symbol).
5. NEVER guess, invent, or infer a source URL. Do not include URLs unless they literally appear in the visible text of the screenshot.
Respond strictly as valid JSON matching:
{"extractedText": string, "suggestedTitle": string, "summary": string, "suggestedTags": string[]}`;

export class GeminiAiProvider implements AiProvider {
  readonly name = "gemini";

  isConfigured(): boolean {
    return isGeminiConfigured();
  }

  async analyze(
    item: CaptureItem,
    imageData?: { buffer: Buffer; mimeType: string } | null
  ): Promise<AiAnalysisResult> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured on the server.");
    }

    const model = getGeminiModel();
    const parts: Array<Record<string, unknown>> = [];

    const contextLines = [
      `Item type: ${item.type}`,
      item.title ? `Current title: ${item.title}` : null,
      item.userNote ? `User note: ${item.userNote}` : null,
      item.sourceUrl ? `Provided source URL: ${item.sourceUrl}` : null,
      item.rawText ? `Captured text:\n${item.rawText}` : null,
    ].filter(Boolean);

    parts.push({
      text: `${GEMINI_SYSTEM_PROMPT}\n\nCapture metadata:\n${contextLines.join("\n")}`,
    });

    if (imageData && imageData.buffer.length > 0) {
      parts.push({
        inline_data: {
          mime_type: imageData.mimeType || "image/png",
          data: imageData.buffer.toString("base64"),
        },
      });
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });

    if (res.status === 429) {
      throw new Error("Gemini API rate limit exceeded (429). Original item is safe.");
    }

    if (!res.ok) {
      throw new Error(`Gemini API request failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      throw new Error("Gemini returned an empty response.");
    }

    let parsed: Partial<AiAnalysisResult>;
    try {
      parsed = JSON.parse(rawText) as Partial<AiAnalysisResult>;
    } catch {
      const cleaned = rawText
        .replace(/^```json\s*/i, "")
        .replace(/```$/i, "")
        .trim();
      parsed = JSON.parse(cleaned) as Partial<AiAnalysisResult>;
    }

    const tags = Array.isArray(parsed.suggestedTags)
      ? parsed.suggestedTags
          .map((t) =>
            String(t)
              .trim()
              .toLowerCase()
              .replace(/^#/, "")
          )
          .filter(Boolean)
          .slice(0, 6)
      : [];

    return {
      extractedText: String(parsed.extractedText ?? "").trim(),
      suggestedTitle: String(parsed.suggestedTitle ?? "").trim().slice(0, 100),
      summary: String(parsed.summary ?? "").trim().slice(0, 400),
      suggestedTags: tags,
    };
  }
}
