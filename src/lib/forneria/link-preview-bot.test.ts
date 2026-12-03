import { describe, expect, it } from "vitest";
import { isLinkPreviewBot } from "./link-preview-bot";

describe("isLinkPreviewBot", () => {
  it("reconnaît les robots d'aperçu et d'indexation", () => {
    for (const ua of [
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_11_1) AppleWebKit/601.2.4 (KHTML, like Gecko) Version/9.0.1 Safari/601.2.4 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
      "WhatsApp/2.23.20.0 A",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "TelegramBot (like TwitterBot)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "curl/8.7.1",
    ]) {
      expect(isLinkPreviewBot(ua), ua).toBe(true);
    }
  });

  it("un agent absent ou vide compte comme robot", () => {
    expect(isLinkPreviewBot(null)).toBe(true);
    expect(isLinkPreviewBot("")).toBe(true);
    expect(isLinkPreviewBot("   ")).toBe(true);
  });

  it("laisse passer les vrais navigateurs, navigateur intégré d'Instagram compris", () => {
    for (const ua of [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_5; fr_FR; fr; scale=3.00; 1179x2556; 734534423)",
      "Mozilla/5.0 (Linux; Android 14; CUBOT X30 Build/UP1A) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36",
    ]) {
      expect(isLinkPreviewBot(ua), ua).toBe(false);
    }
  });
});
