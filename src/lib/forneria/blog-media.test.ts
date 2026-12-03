import { describe, expect, it } from "vitest";
import { parseDataUrl, sniffImageMime } from "./blog-media";

/** Les octets d'en-tête réels de chaque format, complétés pour atteindre les
 *  12 octets que sniffImageMime exige. */
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(8)]);
const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(4)]);
const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP")]);
const avif = Buffer.concat([Buffer.alloc(4), Buffer.from("ftyp"), Buffer.from("avif")]);
const pdf = Buffer.concat([Buffer.from("%PDF"), Buffer.alloc(8)]);
const zip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(8)]);

describe("parseDataUrl", () => {
  it("décode une data-URL et en déduit l'extension", () => {
    const r = parseDataUrl("data:image/png;base64,aGVsbG8=");
    expect(r?.mime).toBe("image/png");
    expect(r?.ext).toBe("png");
    expect(r?.buffer.toString()).toBe("hello");
  });

  it("nettoie l'extension d'un mime composé", () => {
    expect(parseDataUrl("data:image/svg+xml;base64,aGVsbG8=")?.ext).toBe("svg");
  });

  it("rend null sur ce qui n'est pas une data-URL base64", () => {
    expect(parseDataUrl("https://exemple.fr/a.png")).toBeNull();
    expect(parseDataUrl("data:image/png,pas-de-base64")).toBeNull();
  });
});

describe("sniffImageMime", () => {
  it("reconnaît les quatre formats raster acceptés", () => {
    expect(sniffImageMime(jpeg)).toBe("image/jpeg");
    expect(sniffImageMime(png)).toBe("image/png");
    expect(sniffImageMime(webp)).toBe("image/webp");
    expect(sniffImageMime(avif)).toBe("image/avif");
  });

  it("reconnaît les deux formats de pièce jointe", () => {
    expect(sniffImageMime(pdf)).toBe("application/pdf");
    expect(sniffImageMime(zip)).toBe("application/zip");
  });

  it("rend null sur des octets qui ne disent rien", () => {
    expect(sniffImageMime(Buffer.from("du texte ordinaire"))).toBeNull();
  });

  it("rend null sur un contenu trop court pour être jugé", () => {
    expect(sniffImageMime(Buffer.from([0xff, 0xd8]))).toBeNull();
  });
});
