import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const url = "https://www.instagram.com/reel/DgzrGwcojm_/?utm_source=test";
const media = { shortCode: "DgzrGwcojm_", ownerUsername: "minini_s", url: "https://www.instagram.com/p/DgzrGwcojm_/" };
const easyMedia = { statusCode: 1000, data: { platform: "INSTAGRAM", videoId: "DgzrGwcojm_", authorName: "minini_s" } };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "Content-Type": "application/json" },
});
let fetchMock: ReturnType<typeof vi.fn>;
let post: (request: Request) => Promise<Response>;
const request = (link = url) => new Request("https://portal.test/api/verify-link", {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: link }),
});

beforeEach(async () => {
  vi.resetModules();
  vi.stubEnv("APIFY_API_TOKEN", "test-apify-secret");
  vi.stubEnv("EASYKOL_API_KEY", "test-easy-secret");
  vi.stubEnv("EASYKOL_API_EMAIL", "test@example.com");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  post = (await import("../app/api/verify-link/route")).POST;
});

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe("Instagram provider chain", () => {
  it("uses Apify first with canonical input, server-only header and bounded costs", async () => {
    fetchMock.mockResolvedValue(json([media], 201));
    const response = await post(request());
    const result = await response.json();
    expect(result).toMatchObject({ ok: true, status: "valid", authorName: "minini_s", provider: "apify" });
    expect(JSON.stringify(result)).not.toContain("secret");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [endpoint, options] = fetchMock.mock.calls[0];
    expect(endpoint.origin).toBe("https://api.apify.com");
    expect(endpoint.searchParams.get("maxTotalChargeUsd")).toBe("0.01");
    expect(endpoint.searchParams.get("timeout")).toBe("8");
    expect(endpoint.searchParams.get("restartOnError")).toBe("false");
    expect(endpoint.toString()).not.toContain("secret");
    expect(options.headers.Authorization).toBe("Bearer test-apify-secret");
    expect(JSON.parse(options.body)).toMatchObject({ directUrls: ["https://www.instagram.com/reel/DgzrGwcojm_/"], resultsLimit: 1 });
  });

  it.each([
    ["empty data", []], ["wrong shortcode", [{ ...media, shortCode: "another" }]],
    ["wrong returned URL", [{ ...media, url: "https://example.com/p/DgzrGwcojm_/" }]],
    ["wrong URL shortcode", [{ ...media, url: "https://www.instagram.com/p/other/" }]],
    ["missing author", [{ shortCode: media.shortCode }]],
    ["provider error", [{ ...media, error: "private" }]],
    ["malformed payload", { data: [media] }],
  ])("falls back on %s and only accepts independently matched EasyKOL data", async (_label, payload) => {
    fetchMock.mockResolvedValueOnce(json(payload)).mockResolvedValueOnce(json(easyMedia));
    expect(await (await post(request())).json()).toMatchObject({ ok: true, provider: "easykol" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0].pathname).toBe("/external/v1/video");
  });

  it.each([401, 402, 404, 429, 500])("falls back on Apify HTTP %s rather than treating it as a missing video", async (status) => {
    fetchMock.mockResolvedValueOnce(json({}, status)).mockResolvedValueOnce(json(easyMedia));
    expect(await (await post(request())).json()).toMatchObject({ ok: true, provider: "easykol" });
  });

  it("falls back on a timeout and shares the total 30-second budget", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-17T00:00:00Z"));
    const timeout = vi.spyOn(AbortSignal, "timeout");
    fetchMock.mockImplementationOnce(async () => {
      vi.setSystemTime(Date.now() + 10000);
      throw new DOMException("timeout", "TimeoutError");
    }).mockResolvedValueOnce(json(easyMedia));
    expect(await (await post(request())).json()).toMatchObject({ ok: true, provider: "easykol" });
    expect(timeout.mock.calls.map(call => call[0])).toEqual([10000, 20000]);
  });

  it("does not retry Apify or pass when both providers are unavailable", async () => {
    fetchMock.mockRejectedValue(new Error("network failure"));
    expect(await (await post(request())).json()).toMatchObject({ ok: false, status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("rejects incorrect EasyKOL media and does not cache failures", async () => {
    fetchMock.mockImplementation(async endpoint => endpoint.hostname === "api.apify.com"
      ? json([]) : json({ ...easyMedia, data: { ...easyMedia.data, videoId: "different" } }));
    expect(await (await post(request())).json()).toMatchObject({ ok: false, status: "invalid" });
    await post(request());
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("uses EasyKOL alone when Apify is not configured", async () => {
    vi.stubEnv("APIFY_API_TOKEN", "");
    fetchMock.mockResolvedValueOnce(json(easyMedia));
    expect(await (await post(request())).json()).toMatchObject({ ok: true, provider: "easykol" });
    expect(fetchMock.mock.calls[0][0].pathname).toBe("/external/v1/video");
  });

  it("caches successful media across tracking params and p/reel URLs then expires", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    fetchMock.mockImplementation(async () => json([media]));
    await post(request());
    await post(request("https://instagram.com/p/DgzrGwcojm_/?igsh=abc"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1);
    await post(request());
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("coalesces concurrent identical requests within the warm instance", async () => {
    let resolve!: (response: Response) => void;
    fetchMock.mockReturnValue(new Promise<Response>(r => { resolve = r; }));
    const first = post(request()); const second = post(request());
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    resolve(json([media]));
    expect((await Promise.all([first, second])).map(r => r.status)).toEqual([200, 200]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each(["https://instagram.com/profile/", "https://instagram.com/reel/bad/id/", "http://instagram.com/reel/abc/", "https://user:pass@instagram.com/reel/abc/"])("does not spend on malformed Instagram input %s", async link => {
    expect(await (await post(request(link))).json()).toMatchObject({ ok: false, status: "invalid" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leaves YouTube on its existing free oEmbed route", async () => {
    fetchMock.mockResolvedValue(json({ author_name: "Creator" }));
    expect(await (await post(request("https://www.youtube.com/watch?v=abc"))).json()).toMatchObject({ ok: true, platform: "YouTube" });
    expect(fetchMock.mock.calls[0][0]).toContain("youtube.com/oembed");
  });
});
