import type { Customer, Message, Seller } from "./types";
import type { z } from "zod";
import {
  LOG,
  REVIVE,
  PRE,
  routeSchema,
  resolveRoute,
  type Route,
} from "./skills/intent";
import { debriefSchema, localDebrief } from "./skills/debrief_extract_skill";
import {
  preVisitSchema,
  localAssessment,
  gradeLabels,
} from "./skills/pre_visit_skill";
import {
  objectionSchema,
  localObjection,
  roi,
  type Memory,
} from "./skills/objection_revival_skill";
import {
  capabilities,
  hubSettings,
  type Config,
  type Settings,
} from "./settings";
import { retrieve, type libraryChunks } from "./rag";
import { findWebsite, type Research } from "./research";

async function research(
  text: string,
  company: string,
  settings: Settings,
  search: boolean,
) {
  const url = findWebsite(text);
  const empty: Research = { method: "网页未读取", sources: [] };
  if (!url && !search) return null;
  try {
    const res = await fetch("/api/research", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        url,
        company: search ? company : undefined,
        tavilyKey: search ? settings.TAVILY_API_KEY : undefined,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (res.ok) return (await res.json()) as Research;
  } catch {
    /* Web context is optional. */
  }
  return empty;
}

async function streamChat(body: object, append: (text: string) => void) {
  const response = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(85000),
  });
  if (!response.ok || !response.body) {
    const data = await response.json().catch(() => null);
    return data?.error || "请求失败，请检查模型设置";
  }
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "",
    finished = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      pending += part.value;
      const lines = pending.split("\n");
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line) continue;
        const chunk = JSON.parse(line);
        if (chunk.error) return String(chunk.error);
        if (chunk.text) append(chunk.text);
        if (chunk.done) finished = true;
      }
    }
  } finally {
    await reader.cancel();
  }
  return finished ? "" : "回复中断，请重试";
}

export async function answer({
  customer,
  seller,
  chunks,
  settings,
  config,
  message,
  search,
  progress,
}: {
  customer: Customer;
  seller: Seller;
  chunks: ReturnType<typeof libraryChunks>;
  settings: Settings;
  config: Config;
  message: Message;
  search: boolean;
  progress: (reply: Message) => void;
}): Promise<Message> {
  const { hub, text: hasModel, tavily } = capabilities(settings, config);
  const vision = !!message.images?.length;
  const keySettings = {
    ...hubSettings(settings),
    MODEL_PRIMARY: settings.MODEL_PRIMARY,
    MODEL_VISION_SCREENSHOT: settings.MODEL_VISION_SCREENSHOT,
    ...(!hub
      ? {
          DEEPSEEK_API_KEY: settings.DEEPSEEK_API_KEY,
          DEEPSEEK_BASE_URL: settings.DEEPSEEK_BASE_URL,
        }
      : {}),
  };
  const question = message.text || "请根据截图整理关键信息。";
  let modelFailure = "";
  let rewritten = false;
  async function run<T>(
    task: string,
    shape: z.ZodType<T>,
    extra: object = {},
  ): Promise<T | undefined> {
    if (!hasModel || modelFailure) return;
    try {
      const res = await fetch("/api/skills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          task,
          text: message.text,
          settings: keySettings,
          ...extra,
        }),
        signal: AbortSignal.timeout(95000),
      });
      const body = await res.json();
      if (!res.ok) {
        modelFailure = body.error || "模型请求失败";
        return;
      }
      rewritten = !!body.rewritten;
      return shape.parse(body.result);
    } catch {
      modelFailure = "模型无响应或返回格式异常";
    }
  }
  let prediction: Route | undefined;
  if (!vision || hub)
    prediction = await run("ROUTE", routeSchema, {
      images: message.images,
      customer: customer.name,
    });
  if (vision && !prediction?.screenshot) {
    return {
      role: "assistant",
      time: message.time,
      intent: "截图待确认",
      trace: "未写入档案",
      text:
        (modelFailure ||
          (!hub ? "看图需要 AiHubMix API Key" : "未识别到清晰的截图文字")) +
        "。请检查设置或直接粘贴原话。",
    };
  }
  const route = resolveRoute(message.text, customer.name, vision, prediction);
  const name = route.company || customer.name;
  const traceModel = () =>
    modelFailure
      ? modelFailure + " · 本地规则"
      : !hasModel
        ? "本地规则"
        : (vision ? "截图解析 · " : "") +
          settings.MODEL_PRIMARY +
          (rewritten ? " · 已重写" : "");
  const base: Message = {
    role: "assistant",
    time: message.time,
    text: "",
    sources: [],
  };
  if (route.intent === LOG) {
    progress({
      ...base,
      intent: "复盘归档",
      trace: "核对原话",
      text: "正在核对八项档案信息…",
    });
    if (
      route.company &&
      !customer.name.includes(route.company) &&
      !route.company.includes(customer.name)
    ) {
      return {
        ...base,
        intent: "复盘归档",
        trace: "未写入档案",
        text:
          "口述客户与当前档案不一致，请先切换到「" +
          route.company +
          "」再发送。",
      };
    }
    const debrief = hasModel
      ? await run(LOG, debriefSchema)
      : localDebrief(message.text, customer.name);
    if (!debrief)
      return {
        ...base,
        intent: "复盘归档",
        trace: "未写入档案",
        text:
          (modelFailure || "未能核实口述内容") +
          "。原档案已保留，请检查后重试。",
      };
    return { ...base, intent: "复盘归档", trace: traceModel(), debrief };
  }
  const memory: Memory =
    name === customer.name
      ? {
          team: customer.team,
          kp: customer.kp,
          standing: customer.standing,
          status: customer.status,
          style: customer.style,
          need: customer.need,
          tier: customer.tier,
          competitor: customer.competitor,
          blocker: customer.blocker,
          budget: customer.budget,
          stage: customer.stage,
          next: customer.next,
        }
      : {};
  const isPre = route.intent === PRE;
  const isRevival = route.intent === REVIVE;
  const intent = isPre ? "拜访摸底" : isRevival ? "异议破局" : "资料问答";
  progress({
    ...base,
    intent,
    trace: seller.name,
    text: isRevival ? "正在核对客户档案和同行案例…" : "正在查找相关资料…",
  });
  const terms = [
    message.text,
    route.screenshot,
    ...(isRevival
      ? [
          memory.standing,
          memory.status,
          memory.need,
          memory.competitor,
          memory.blocker,
        ]
      : []),
  ]
    .filter(Boolean)
    .join("\n");
  const [local, web] = await Promise.all([
    retrieve(terms || name, chunks, seller.id, settings, hub),
    research(
      question,
      name,
      settings,
      tavily && (search || (isPre && name === message.text.trim())),
    ),
  ]);
  const sources = [...local.sources, ...(web?.sources ?? [])];
  const trace = [
    isRevival && "客户档案",
    local.method + " · " + local.sources.length + " 条",
    web?.method,
  ]
    .filter(Boolean)
    .join(" / ");
  const reply = { ...base, intent, sources, trace };
  const prior = customer.messages
    .filter((m) => m.text && m.intent !== "本地检索")
    .slice(-8);
  const card = {
    name: seller.name,
    product: seller.product.slice(0, 3000),
    audience: seller.audience.slice(0, 1500),
    price: seller.price.slice(0, 1500),
  };
  const details = {
    customer: name,
    screenshot: route.screenshot,
    memory,
    card,
    sources,
    history:
      name === customer.name
        ? prior.slice(-4).map((m) => m.role + " " + m.text.slice(0, 740))
        : [],
  };
  if (isPre) {
    progress({ ...reply, text: "正在结合卖家业务名片评估匹配度…" });
    const result =
      (await run(PRE, preVisitSchema, details)) ??
      localAssessment(
        [question, ...(web?.sources ?? []).map((s) => s.text)].join("\n"),
        seller.product,
      );
    return {
      ...reply,
      trace: trace + " · " + traceModel(),
      text: [
        result.grade + " 级 · " + gradeLabels[result.grade],
        result.assessment,
        "\n见客必问",
        ...result.questions.map((q, i) => i + 1 + ". " + q),
      ].join("\n"),
      copies: [
        {
          label: result.grade === "D" ? "低成本核实" : "破冰开场",
          text: result.opening,
        },
      ],
    };
  }
  if (isRevival) {
    progress({ ...reply, text: "正在检查案例依据和两种回复话术…" });
    const result =
      (await run(REVIVE, objectionSchema, details)) ?? localObjection(memory);
    const proof = result.caseEvidence;
    const reason = proof
      ? "同行案例 [" + proof.source + "]\n" + proof.quote
      : "未找到可核实的同行案例，先算人力成本。\n" + roi;
    return {
      ...reply,
      trace: trace + " · " + traceModel(),
      text: [result.diagnosis, reason, "二次激活 · " + result.revival].join(
        "\n\n",
      ),
      copies: [
        { label: "温和顾问式", text: result.consultant },
        { label: "同行焦虑刺激式", text: result.urgency },
      ],
    };
  }
  function fallback(reason: string) {
    return {
      ...reply,
      intent: "本地检索",
      text:
        reason +
        "\n" +
        (sources.length
          ? "下方可查看检索到的原文。"
          : "没有匹配的资料，可粘贴更多线索。"),
    };
  }
  if (!hasModel) return fallback("当前未配置文本模型密钥，已使用本地检索。");
  if (modelFailure) return fallback(modelFailure);
  reply.intent = settings.MODEL_PRIMARY;
  progress({ ...reply, text: "正在生成…" });
  const context = [
    "当前客户：" + name,
    "卖家公司：" + seller.name,
    ...sources.map((s) => "[" + s.source + "]\n" + s.text),
  ].join("\n\n");
  const history = prior.map((m) => ({
    role: m.role,
    content: m.text.slice(0, 3000),
  }));
  const error = await streamChat(
    {
      settings: keySettings,
      text: [question, route.screenshot]
        .filter(Boolean)
        .join("\n")
        .slice(0, 24000),
      history,
      context: context.slice(0, 16000),
    },
    (delta) => {
      reply.text += delta;
      progress({ ...reply });
    },
  ).catch(() => "模型连接中断，请检查网络后重试");
  if (!reply.text.trim()) return fallback(error || "模型未返回文本。");
  if (error) reply.text += "\n\n" + error;
  return reply;
}
