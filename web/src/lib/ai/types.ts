import type { CaptureItem } from "../types";

export interface AiAnalysisResult {
  extractedText: string;
  suggestedTitle: string;
  summary: string;
  suggestedTags: string[];
}

export interface AiProvider {
  readonly name: string;
  isConfigured(): boolean;
  analyze(
    item: CaptureItem,
    imageData?: { buffer: Buffer; mimeType: string } | null
  ): Promise<AiAnalysisResult>;
}
