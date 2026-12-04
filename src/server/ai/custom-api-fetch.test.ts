import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  assertCustomAIHostnameResolvesPublic,
  createCustomAIFetch,
} from "./custom-api-fetch";

describe("custom API SSRF fetch guard", () => {
  it("rejects DNS answers containing private or metadata addresses", async () => {
    await expect(
      assertCustomAIHostnameResolvesPublic("api.example.com", async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "169.254.169.254", family: 4 },
      ]),
    ).rejects.toThrow(/非公网|元数据/);
    await expect(
      assertCustomAIHostnameResolvesPublic("api.example.com", async () => [
        { address: "::1", family: 6 },
      ]),
    ).rejects.toThrow(/非公网|本机/);
  });

  it("allows a public DNS answer and forces manual redirects", async () => {
    const fetchFunction = vi.fn(async () => new Response("{}", { status: 200 }));
    const guarded = createCustomAIFetch("https://api.example.com/v1", {
      lookupFunction: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchFunction,
    });
    await expect(
      guarded("https://api.example.com/v1/chat/completions", { method: "POST" }),
    ).resolves.toBeInstanceOf(Response);
    expect(fetchFunction).toHaveBeenCalledWith(
      "https://api.example.com/v1/chat/completions",
      expect.objectContaining({ redirect: "manual" }),
    );
  });

  it("rejects cross-origin requests and redirect responses", async () => {
    const lookupFunction = async () => [
      { address: "93.184.216.34", family: 4 },
    ];
    const crossOrigin = createCustomAIFetch("https://api.example.com/v1", {
      lookupFunction,
      fetchFunction: async () => new Response("{}", { status: 200 }),
    });
    await expect(crossOrigin("https://other.example.com/v1/models")).rejects.toThrow(
      /源站/,
    );

    const redirecting = createCustomAIFetch("https://api.example.com/v1", {
      lookupFunction,
      fetchFunction: async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://169.254.169.254/latest/meta-data" },
        }),
    });
    await expect(
      redirecting("https://api.example.com/v1/chat/completions"),
    ).rejects.toThrow(/重定向/);
  });
});
