import { describe, expect, it } from "vitest";
import { deviceLabel, parseUserAgent } from "./user-agent";

const UA = {
  chromeMac:
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  safariIphone:
    "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  edgeWindows:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0",
  firefoxLinux: "Mozilla/5.0 (X11; Linux x86_64; rv:127.0) Gecko/20100101 Firefox/127.0",
  chromeAndroidPhone:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  chromeAndroidTablet:
    "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  safariIpad:
    "Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
};

describe("parseUserAgent", () => {
  it("Chrome sur macOS (desktop)", () => {
    expect(parseUserAgent(UA.chromeMac)).toEqual({ device: "desktop", browser: "Chrome", os: "macOS" });
  });
  it("Safari sur iPhone (mobile)", () => {
    expect(parseUserAgent(UA.safariIphone)).toEqual({ device: "mobile", browser: "Safari", os: "iOS" });
  });
  it("Edge sur Windows (pas Chrome)", () => {
    expect(parseUserAgent(UA.edgeWindows)).toEqual({ device: "desktop", browser: "Edge", os: "Windows" });
  });
  it("Firefox sur Linux", () => {
    expect(parseUserAgent(UA.firefoxLinux)).toEqual({ device: "desktop", browser: "Firefox", os: "Linux" });
  });
  it("Android téléphone vs tablette", () => {
    expect(parseUserAgent(UA.chromeAndroidPhone).device).toBe("mobile");
    expect(parseUserAgent(UA.chromeAndroidTablet).device).toBe("tablet");
  });
  it("iPad → tablet", () => {
    expect(parseUserAgent(UA.safariIpad)).toEqual({ device: "tablet", browser: "Safari", os: "iOS" });
  });
  it("user-agent null ou vide", () => {
    expect(parseUserAgent(null)).toEqual({ device: "desktop", browser: null, os: null });
    expect(deviceLabel(null)).toBeNull();
  });
});

describe("deviceLabel", () => {
  it("assemble navigateur et OS", () => {
    expect(deviceLabel(UA.chromeMac)).toBe("Chrome · macOS");
    expect(deviceLabel(UA.safariIphone)).toBe("Safari · iOS");
  });
});
