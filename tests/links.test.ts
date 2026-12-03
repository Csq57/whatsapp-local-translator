import { describe, expect, it } from "vitest";
import { translateKeepingLinks } from "../src/links";

describe("literal links", () => {
  it("translates only prose around repeated links, preserving case, escapes and fragments", async () => {
    const url = "https://example.com/Aa%2Fb?Key=AB+c&X=9#Top";
    const text = `See ${url} now.\nAgain: ${url}`;
    await expect(translateKeepingLinks(text, async part => part.toLowerCase()))
      .resolves.toBe(`see ${url} now.\nagain: ${url}`);
  });
  it("recognizes a case-sensitive URL immediately after Chinese text", async () => {
    const url = "https://example.com/AbC?Key=A%2Fb#Top";
    await expect(translateKeepingLinks("请看" + url + " 。", async () => "See"))
      .resolves.toBe("See" + url + " 。");
  });
  it("returns a standalone link unchanged without invoking the translator", async () => {
    await expect(translateKeepingLinks("https://example.com/AbC", async () => {
      throw Error("a URL reached the translation model");
    })).resolves.toBe("https://example.com/AbC");
  });
});
