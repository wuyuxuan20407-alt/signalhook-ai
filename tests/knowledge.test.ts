import { test } from "node:test";
import assert from "node:assert/strict";
import {
  bm25,
  cosine,
  documentChunks,
  libraryChunks,
  retrieve,
  splitText,
} from "../src/lib/rag";
import { sellers } from "../src/data/seeds";
import { defaults } from "../src/lib/settings";
import { findWebsite, publicUrl } from "../src/lib/research";

test("split near headings, keep tail and long paragraphs, decode md and txt", () => {
  const input = "甲".repeat(365) + "\n\n# 案例\n" + "乙".repeat(1205);
  for (const ext of ["md", "TXT"]) {
    const file = {
      name: "手册." + ext,
      url: "data:text/plain;base64," + Buffer.from(input).toString("base64"),
    };
    const chunks = documentChunks(file);
    assert.equal(chunks[1].source, file.name + " #2");
    assert.ok(chunks[1].text.startsWith("# 案例"));
    assert.ok(
      chunks
        .slice(0, -1)
        .every((c) => c.text.length <= 500 && c.text.length >= 300),
    );
    assert.equal(chunks.map((c) => c.text).join(""), input.replace("\n\n", ""));
  }
  assert.deepEqual(splitText("\r\n  "), []);
  assert.deepEqual(documentChunks({ name: "x.pdf", url: "" }), []);
});
test("BM25 ranks Chinese and Latin terms, isolates sellers and works without network", async (t) => {
  const calls = t.mock.method(globalThis, "fetch", () => {
    throw Error("unexpected");
  });
  const crm = libraryChunks(sellers[0]);
  const laser = libraryChunks(sellers[1]);
  assert.match(bm25("RG-4020 厚板外协", laser)[0].text, /RG-4020/);
  assert.equal(bm25("厚板外协", crm).length, 0);
  const offline = await retrieve("外贸线索", crm, "test", defaults, false);
  assert.equal(offline.method, "BM25");
  assert.ok(offline.sources.length > 0 && offline.sources.length <= 3);
  assert.equal(calls.mock.callCount(), 0);
});
test("cosine selects top three; embedding transport and shape failures degrade to BM25", async (t) => {
  const chunks = ["甲乙", "丙丁", "测试产品", "工具"].map((text) => ({
    text,
    source: text,
  }));
  const query = () => retrieve("测试", chunks, "demo", defaults, true);
  const fn = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      embeddings: [
        [1, 0],
        [1, 3],
        [-1, 0],
        [1, 0],
        [2, 1],
      ],
    }),
  );
  assert.deepEqual(
    (await query()).sources.map((s) => s.text),
    ["测试产品", "工具", "甲乙"],
  );
  assert.throws(() => cosine([0], [0]));
  fn.mock.mockImplementation(async () => Response.json({ embeddings: [[0]] }));
  assert.equal((await query()).method, "BM25 回退");
  fn.mock.mockImplementation(async () => {
    throw new Error("offline");
  });
  assert.equal((await query()).sources[0].text, "测试产品");
});
test("extract only a public HTTP(S) website and discard tokens", () => {
  assert.equal(
    publicUrl(
      findWebsite("官网 https://example.org/contact?token=demo，看看产品")!,
    ),
    "https://example.org/contact",
  );
  assert.equal(findWebsite("还没有官网"), undefined);
  assert.equal(findWebsite("example.org"), "https://example.org");
  for (const raw of [
    "file:///etc/example",
    "http://localhost",
    "http://127.0.0.1",
    "https://user:secret@example.org",
  ])
    assert.equal(publicUrl(raw), undefined);
});
