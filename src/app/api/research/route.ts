import { z } from "zod";
import { checkRequest, failure } from "@/lib/server/gateway";
import { publicUrl, type Research, type Source } from "@/lib/research";

const schema = z.object({
  url: z.string().max(2048).optional(),
  company: z.string().trim().max(120).optional(),
  tavilyKey: z.string().trim().max(1024).optional(),
});

async function readPage(url: string, signal: AbortSignal) {
  const result = await fetch("https://r.jina.ai/" + url, {
    headers: { Accept: "text/plain", "X-Return-Format": "markdown" },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
  });
  if (!result.ok || !result.body) return "";
  const reader = result.body.pipeThrough(new TextDecoderStream()).getReader();
  let text = "";
  try {
    while (text.length < 6000) {
      const chunk = await reader.read();
      if (chunk.done) break;
      text += chunk.value;
    }
  } finally {
    await reader.cancel();
  }
  if (
    /Warning: Target URL returned error|^(?:Error:|Unauthorized|Forbidden|SecurityCompromiseError)/im.test(
      text,
    )
  )
    return "";
  return text.slice(0, 6000).trim();
}

async function lookup(
  company: string,
  key: string,
  signal: AbortSignal,
): Promise<Source[]> {
  const res = await fetch("https://api.tavily.com/search", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + key,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: company + " 企业官网 近期业务",
      max_results: 3,
      search_depth: "basic",
    }),
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!res.ok) return [];
  const { results } = z
    .object({
      results: z.array(
        z.object({ title: z.string(), content: z.string(), url: z.string() }),
      ),
    })
    .parse(await res.json());
  return results
    .slice(0, 3)
    .filter((r) => r.content.trim() && publicUrl(r.url))
    .map((r) => ({
      source: r.title.slice(0, 120),
      text: r.content.slice(0, 1400),
      url: r.url,
    }));
}

export async function POST(req: Request) {
  try {
    checkRequest(req, 12000);
    const { url, company, tavilyKey } = schema.parse(await req.json());
    const website = url && publicUrl(url);
    if (website) {
      const text = await readPage(website, req.signal).catch(() => "");
      if (text)
        return Response.json({
          method: "Jina",
          sources: [{ source: new URL(website).hostname, text, url: website }],
        } satisfies Research);
    }
    const key = tavilyKey || process.env.TAVILY_API_KEY?.trim();
    const sources =
      company && key
        ? await lookup(company, key, req.signal).catch(() => [])
        : [];
    return Response.json({
      method: sources.length ? "Tavily" : "网页未读取",
      sources,
    } satisfies Research);
  } catch (error) {
    return failure(error);
  }
}
