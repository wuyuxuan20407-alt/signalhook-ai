import { get, set, del } from "idb-keyval";
import { hubSettings, type Settings } from "./settings";
import type { Seller } from "./types";
import type { Source } from "./research";

// Keep paragraph and heading breaks when possible. A short last fragment is valid.
export function splitText(input: string): string[] {
  const text = input
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const chunks: string[] = [];
  let cursor = 0;
  while (text.length - cursor > 500) {
    const window = text.slice(cursor + 299, cursor + 500);
    let position = Math.max(
      window.lastIndexOf("\n\n"),
      window.lastIndexOf("\n#"),
    );
    if (position === -1) position = window.lastIndexOf("\n");
    if (position === -1)
      position = Math.max(
        ...["。", "！", "？", ". ", "；"].map((s) => window.lastIndexOf(s)),
      );
    let end = cursor + (position < 0 ? 500 : 300 + position);
    if (/[\uD800-\uDBFF]/.test(text[end - 1])) end--;
    const part = text.slice(cursor, end).trim();
    if (part) chunks.push(part);
    cursor = end;
    while (cursor < text.length && /\s/.test(text[cursor])) cursor++;
  }
  const last = text.slice(cursor).trim();
  if (last) chunks.push(last);
  return chunks;
}

export function documentChunks(file: Seller["files"][number]): Source[] {
  if (!/\.(md|txt)$/i.test(file.name)) return [];
  try {
    const bytes = Uint8Array.from(atob(file.url.split(",")[1]), (c) =>
      c.charCodeAt(0),
    );
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("gb18030").decode(bytes);
    }
    return splitText(text).map((text, i) => ({
      source: file.name + " #" + (i + 1),
      text,
    }));
  } catch {
    return [];
  }
}

export function libraryChunks(s: Seller): Source[] {
  const card = [s.product, s.price, s.audience].join("\n");
  return [
    ...s.files.flatMap(documentChunks),
    ...splitText(card).map((text, i) => ({
      source: s.name + " 业务名片 #" + (i + 1),
      text,
    })),
    ...s.cases.map((text, i) => ({
      source: s.name + " 示例案例 #" + (i + 1),
      text,
    })),
  ];
}

function tokens(input: string) {
  const terms: string[] = [];
  for (const word of input
    .toLowerCase()
    .match(/[\p{Script=Han}]+|[a-z0-9]+/gu) ?? []) {
    if (!/\p{Script=Han}/u.test(word) || word.length === 1) terms.push(word);
    else
      for (let i = 1; i < word.length; i++)
        terms.push(word.slice(i - 1, i + 1));
  }
  return terms;
}
export function bm25(query: string, chunks: Source[]) {
  const terms = new Set(tokens(query));
  const df = new Map<string, number>();
  const docs = chunks.map((chunk) => {
    const words = tokens(chunk.source + " " + chunk.text);
    const counts = new Map<string, number>();
    for (const w of words)
      if (terms.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const w of counts.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    return { counts, length: words.length, chunk };
  });
  const average = docs.reduce((n, d) => n + d.length, 0) / docs.length || 1;
  return docs
    .map(({ chunk, counts, length }) => {
      let score = 0;
      for (const [word, count] of counts) {
        const idf = Math.log((docs.length + 1) / ((df.get(word) ?? 0) + 0.5));
        score +=
          (idf * count * 2.2) /
          (count + 1.2 * (0.25 + (0.75 * length) / average));
      }
      return { chunk, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((r) => r.chunk);
}

export function cosine(a: number[], b: number[]) {
  if (!a.length || a.length !== b.length) throw new Error("向量维度不匹配");
  let dot = 0,
    aa = 0,
    bb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    aa += a[i] ** 2;
    bb += b[i] ** 2;
  }
  const score = dot / Math.sqrt(aa * bb);
  if (!Number.isFinite(score)) throw new Error("向量无效");
  return score;
}

type Cache = { model: string; vectors: Map<string, number[]> };
const vectorKey = (sellerId: string) => "signalhook.vectors." + sellerId;
export async function clearVectors(sellerId: string) {
  try {
    await del(vectorKey(sellerId));
  } catch {
    /* Private browsing may disable IndexedDB. */
  }
}
async function loadVectors(key: string, model: string) {
  try {
    const saved = await get<Cache>(key);
    if (saved?.model === model && saved.vectors instanceof Map)
      return saved.vectors;
  } catch {
    /* An in-memory index works without IndexedDB. */
  }
  return new Map<string, number[]>();
}
async function saveVectors(
  key: string,
  model: string,
  vectors: Map<string, number[]>,
) {
  try {
    await set(key, { model, vectors } satisfies Cache);
  } catch {
    /* Caching is optional. */
  }
}
async function vectorsFor(
  texts: string[],
  settings: Settings,
  signal: AbortSignal,
) {
  const res = await fetch("/api/embeddings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify({
      values: texts,
      settings: hubSettings(settings),
    }),
  });
  if (!res.ok) throw new Error("向量接口不可用");
  const { embeddings } = await res.json();
  if (
    !Array.isArray(embeddings) ||
    embeddings.length !== texts.length ||
    embeddings.some((v) => !Array.isArray(v) || !v.every(Number.isFinite))
  )
    throw new Error("向量缺失");
  return embeddings as number[][];
}

export async function retrieve(
  query: string,
  chunks: Source[],
  sellerId: string,
  settings: Settings,
  useVectors: boolean,
) {
  if (useVectors && chunks.length && query.trim()) {
    try {
      const signal = AbortSignal.timeout(15000);
      const key = vectorKey(sellerId);
      const model = settings.AIHUBMIX_BASE_URL + "|" + settings.MODEL_EMBEDDING;
      const known = await loadVectors(key, model);
      const texts = chunks.map((c) => c.text);
      const missing = [...new Set(texts.filter((t) => !known.has(t)))];
      const inputs = [query.slice(0, 1800), ...missing];
      let queryVector: number[] = [];
      try {
        for (let i = 0; i < inputs.length; i += 32) {
          const batch = await vectorsFor(
            inputs.slice(i, i + 32),
            settings,
            signal,
          );
          if (!i) queryVector = batch[0];
          batch.forEach((vector, j) => {
            if (i + j === 0) return;
            cosine(queryVector, vector);
            known.set(inputs[i + j], vector);
          });
        }
      } finally {
        // Resume large imports after a timeout instead of re-embedding prior batches.
        if (missing.length && known.size) void saveVectors(key, model, known);
      }
      const ranked = chunks.map((chunk) => ({
        chunk,
        score: cosine(queryVector, known.get(chunk.text)!),
      }));
      return {
        method: "向量检索",
        sources: ranked
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map((r) => r.chunk),
      };
    } catch {
      /* Network, storage and malformed model output all allow local retrieval. */
    }
  }
  return {
    method: useVectors ? "BM25 回退" : "BM25",
    sources: bm25(query, chunks),
  };
}
