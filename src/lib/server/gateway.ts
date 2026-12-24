import { createOpenAI } from "@ai-sdk/openai";
import { z } from "zod";
import { defaults, type Config, type Settings } from "../settings";

export function serverConfig(): Config {
  const values = { ...defaults };
  for (const key in values) {
    if (!key.endsWith("_KEY"))
      values[key] = process.env[key]?.trim() || defaults[key];
  }
  return {
    defaults: values,
    visionPinned: !!process.env.MODEL_VISION_SCREENSHOT?.trim(),
    hub: !!process.env.AIHUBMIX_API_KEY?.trim(),
    deepseek: !!process.env.DEEPSEEK_API_KEY?.trim(),
    tavily: !!process.env.TAVILY_API_KEY?.trim(),
  };
}

export const settingsSchema = z
  .record(
    z.string().max(60),
    z
      .string()
      .trim()
      .max(1024)
      .regex(/^[^\r\n]*$/),
  )
  .default({});
export class RequestError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function checkRequest(req: Request, limit: number) {
  const origin = req.headers.get("origin");
  if (
    (origin && new URL(origin).host !== req.headers.get("host")) ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    throw new RequestError("仅允许同源请求", 403);
  if (Number(req.headers.get("content-length")) > limit)
    throw new RequestError("内容过大，请缩短或分批发送", 413);
}

export function failure(error: unknown) {
  if (error instanceof RequestError)
    return Response.json({ error: error.message }, { status: error.status });
  if (error instanceof z.ZodError || error instanceof SyntaxError)
    return Response.json({ error: "请求格式或内容长度有误" }, { status: 400 });
  return Response.json({ error: providerError(error) }, { status: 502 });
}
export function providerError(error: unknown) {
  const status = (error as { statusCode?: number })?.statusCode;
  if (status === 401 || status === 403)
    return "网关验证失败，请检查 API Key 和模型权限";
  if (status === 404 || status === 400)
    return "模型或请求不受支持，请检查接口地址和模型 ID";
  if (status === 429) return "网关请求受限，请稍后重试";
  return "网关暂不可用，请检查网络和模型设置";
}

export function gateway(s: Settings, allowDeepSeek = false) {
  const config = serverConfig();
  const direct = allowDeepSeek && !s.AIHUBMIX_API_KEY && !config.hub;
  const prefix = direct ? "DEEPSEEK" : "AIHUBMIX";
  const key = prefix + "_API_KEY";
  const url = prefix + "_BASE_URL";
  const apiKey = s[key] || process.env[key]?.trim();
  if (!apiKey) throw new RequestError("请先在模型设置中填写 AiHubMix API Key");
  // A browser can select a trusted endpoint, but cannot redirect server credentials.
  const trusted = config.defaults[url].replace(/\/+$/, "");
  const baseURL = (s[url] || trusted).replace(/\/+$/, "");
  if (baseURL !== trusted && !(baseURL === defaults[url] && s[key]))
    throw new RequestError("自定义网关地址须先在服务端 .env.local 中配置");
  const endpoint = new URL(baseURL);
  if (
    endpoint.username ||
    endpoint.password ||
    endpoint.search ||
    endpoint.hash ||
    (endpoint.protocol !== "https:" &&
      !["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname))
  )
    throw new RequestError("网关地址须使用 HTTPS");
  const provider = createOpenAI({
    apiKey,
    baseURL,
    fetch: (input, init) =>
      fetch(input, { ...init, redirect: "error", cache: "no-store" }),
  });
  return {
    provider,
    apiKey,
    baseURL,
    model: (key: string) => {
      // A server-pinned vision model takes precedence over stale browser settings.
      if (key === "MODEL_VISION_SCREENSHOT" && config.visionPinned)
        return config.defaults[key];
      return s[key] || config.defaults[key];
    },
  };
}
