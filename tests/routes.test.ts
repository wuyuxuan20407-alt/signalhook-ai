import { test } from "node:test";
import assert from "node:assert/strict";
import { POST as chat } from "../src/app/api/chat/route";
import { POST as research } from "../src/app/api/research/route";
import { POST as transcribe } from "../src/app/api/transcribe/route";
import { POST as embeddings } from "../src/app/api/embeddings/route";
import { GET as config } from "../src/app/api/config/route";
import { defaults } from "../src/lib/settings";

// No test sends a request to a hosted provider.
for (const k in defaults) delete process.env[k];
const settings = { AIHUBMIX_API_KEY: "qa-hub" };
function json(payload: object) {
  return new Request("http://localhost/api", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}
test("environment keys stay server-side; disallow endpoint redirection and cross-origin POSTs", async (t) => {
  process.env.AIHUBMIX_API_KEY = "qa-server";
  t.after(() => {
    delete process.env.AIHUBMIX_API_KEY;
  });
  const mock = t.mock.method(globalThis, "fetch", () => {
    throw Error("unexpected network");
  });
  assert.ok(!(await config().text()).includes("qa-server"));
  const blocked = await chat(
    json({
      text: "check",
      settings: { AIHUBMIX_BASE_URL: "https://invalid.example/v1" },
    }),
  );
  assert.equal(blocked.status, 400);
  const foreign = json({ text: "test" });
  foreign.headers.set("origin", "https://invalid.example");
  assert.equal((await chat(foreign)).status, 403);
  assert.equal(mock.mock.callCount(), 0);
});
test("text streams through chat completions, screenshots select the vision model", async (t) => {
  const seen: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://aihubmix.com/v1/chat/completions");
    assert.equal(
      new Headers(init.headers).get("authorization"),
      "Bearer qa-hub",
    );
    const payload = JSON.parse(String(init.body));
    assert.equal(payload.stream, true);
    if (payload.model === "qa-vision")
      assert.match(JSON.stringify(payload.messages), /image_url/);
    seen.push(payload.model);
    const frame = {
      id: "m2",
      model: payload.model,
      created: 1,
      choices: [
        { index: 0, delta: { content: "回复" }, finish_reason: "stop" },
      ],
    };
    return new Response(
      "data: " + JSON.stringify(frame) + "\n\ndata: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } },
    );
  });
  for (const images of [[], ["data:image/png;base64,YQ=="]]) {
    const res = await chat(
      json({
        text: "客户",
        images,
        settings: { ...settings, MODEL_VISION_SCREENSHOT: "qa-vision" },
      }),
    );
    const output = await res.text();
    assert.match(output, /回复/);
    assert.match(output, /"done":true/);
  }
  assert.deepEqual(seen, ["deepseek-v4.1-flash-1214", "qa-vision"]);
});
test("embeddings use the selected model, only send provided inputs", async (t) => {
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(String(url), "https://aihubmix.com/v1/embeddings");
    const payload = JSON.parse(String(init.body));
    assert.deepEqual(payload.input, ["测试"]);
    assert.equal(payload.model, "qa-embedding");
    return Response.json({
      data: [{ index: 0, embedding: [0, 1] }],
      usage: { prompt_tokens: 1, total_tokens: 1 },
    });
  });
  const result = await embeddings(
    json({
      settings: { ...settings, MODEL_EMBEDDING: "qa-embedding" },
      values: ["测试"],
    }),
  );
  assert.deepEqual(await result.json(), { embeddings: [[0, 1]] });
});
test("multipart transcription forwards audio and model, rejects empty clips and missing keys", async (t) => {
  const mock = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      assert.equal(url, "https://aihubmix.com/v1/audio/transcriptions");
      const body = init.body as FormData;
      assert.equal(body.get("model"), "whisper-1");
      assert.equal(body.get("settings"), null);
      assert.equal((body.get("file") as File).size, 4);
      return Response.json({ text: "  下周拜访  " });
    },
  );
  const call = (clip: string, options: object) => {
    const form = new FormData();
    form.append("settings", JSON.stringify(options));
    form.append(
      "file",
      new File([clip], "speech.webm", { type: "audio/webm" }),
    );
    return transcribe(
      new Request("http://localhost/api/transcribe", {
        method: "POST",
        body: form,
      }),
    );
  };
  assert.equal((await call("", settings)).status, 400);
  assert.equal((await call("test", {})).status, 400);
  assert.deepEqual(await (await call("test", settings)).json(), {
    text: "下周拜访",
  });
  assert.equal(mock.mock.callCount(), 1);
});
test("no website, Jina timeout, optional Tavily and full outage", async (t) => {
  const request = (data: object) =>
    research(json(data)).then((res) => res.json());
  const fn = t.mock.method(
    globalThis,
    "fetch",
    async (url: string, init: RequestInit) => {
      if (url.startsWith("https://r.jina.ai/"))
        throw new DOMException("timeout", "TimeoutError");
      assert.equal(url, "https://api.tavily.com/search");
      assert.equal(
        new Headers(init.headers).get("Authorization"),
        "Bearer qa-search",
      );
      return Response.json({
        results: [
          { title: "官网", url: "https://example.org", content: "企业资料" },
        ],
      });
    },
  );
  assert.deepEqual((await request({})).sources, []);
  assert.equal(fn.mock.callCount(), 0);
  const params = { url: "https://example.org", company: "测试公司" };
  assert.deepEqual((await request(params)).sources, []);
  assert.equal(
    (await request({ ...params, tavilyKey: "qa-search" })).method,
    "Tavily",
  );
  fn.mock.mockImplementation(
    async () => new Response("unavailable", { status: 503 }),
  );
  assert.deepEqual(
    (await request({ ...params, tavilyKey: "qa-search" })).sources,
    [],
  );
});

test("server vision pin takes precedence over a copied primary model ID", async (t) => {
  const { gateway } = await import("../src/lib/server/gateway");
  process.env.MODEL_VISION_SCREENSHOT = "pinned-vision";
  t.after(() => {
    delete process.env.MODEL_VISION_SCREENSHOT;
  });
  const { model } = gateway({
    ...settings,
    MODEL_PRIMARY: "text",
    MODEL_VISION_SCREENSHOT: "text",
  });
  assert.equal(model("MODEL_PRIMARY"), "text");
  assert.equal(model("MODEL_VISION_SCREENSHOT"), "pinned-vision");
});
