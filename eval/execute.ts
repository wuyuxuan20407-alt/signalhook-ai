import { POST } from "../src/app/api/skills/route";
import { defaults } from "../src/lib/settings";
import { LOG, PRE, resolveRoute, routeSchema } from "../src/lib/skills/intent";
import { debriefSchema } from "../src/lib/skills/debrief_extract_skill";
import { preVisitSchema } from "../src/lib/skills/pre_visit_skill";
import { objectionSchema } from "../src/lib/skills/objection_revival_skill";
import { contextFor, imageBytes, type Sample } from "./dataset";
import { scoreSlots, scoreCopy } from "./score";

export const repeats = 3;
export function visionModel() {
  return (
    process.env.MODEL_VISION_SCREENSHOT?.trim() ||
    defaults.MODEL_VISION_SCREENSHOT
  );
}
export function models(env: Record<string, string | undefined>) {
  return [
    ...new Set([
      env.MODEL_PRIMARY?.trim() || defaults.MODEL_PRIMARY,
      ...(env.EVAL_MODELS || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ]),
  ].map((id) => {
    if (
      !/^[a-zA-Z0-9][\w.:/+@-]{0,159}$/.test(id) ||
      id === env.AIHUBMIX_API_KEY ||
      /^sk-/i.test(id)
    )
      throw Error("请检查模型 ID，勿将 Key 写入模型列表");
    return id;
  });
}
export interface Trial {
  model: string;
  id: string;
  repeat: number;
  started: string;
  durationMs: number;
  status: "success" | "error" | "misroute" | "not_run";
  reason?: string;
  rawIntent?: string;
  intent?: string;
  copy?: ReturnType<typeof scoreCopy>;
  slots?: ReturnType<typeof scoreSlots>;
  evidence: Record<string, unknown>;
}
class SkillError extends Error {}
async function invoke(
  task: string,
  trial: Trial,
  item: Sample,
  context: object,
) {
  const imageRoute = task === "ROUTE" && !!item.image;
  const requested = imageRoute ? visionModel() : trial.model;
  const start = performance.now();
  const response = await POST(
    new Request("http://localhost/api/skills", {
      method: "POST",
      body: JSON.stringify({
        settings: {
          MODEL_PRIMARY: trial.model,
          MODEL_VISION_SCREENSHOT: visionModel(),
        },
        task,
        text: item.text,
        ...context,
      }),
    }),
  );
  const body = await response.json();
  trial.evidence[task] = {
    model: body.modelId ?? requested,
    status: response.status,
    ms: Math.round(performance.now() - start),
    diagnostics: body.diagnostics,
  };
  // Gateway failures are sanitized by the same handler used by the web app.
  if (!response.ok)
    throw new SkillError(task + " HTTP " + response.status + " " + body.error);
  if (imageRoute && body.modelId !== requested)
    throw new SkillError("视觉路由模型与配置不一致");
  return body;
}

export async function execute(
  item: Sample,
  model: string,
  repeat: number,
  skip?: string,
): Promise<Trial> {
  const { id, expected } = item;
  const row: Trial = {
    id,
    model,
    repeat,
    started: new Date().toISOString(),
    durationMs: 0,
    status: "not_run",
    evidence: {},
  };
  if (expected.intent === LOG) row.slots = scoreSlots(expected);
  if (skip) return { ...row, reason: skip };
  const start = performance.now();
  try {
    const image = imageBytes(item);
    const images = image
      ? ["data:image/png;base64," + image.toString("base64")]
      : [];
    const prediction = routeSchema.parse(
      (await invoke("ROUTE", row, item, { images, customer: item.customer }))
        .result,
    );
    row.rawIntent = prediction.intent;
    row.evidence.prediction = prediction;
    if (image && !prediction.screenshot?.trim())
      throw new SkillError("截图未解析");
    const route = resolveRoute(item.text, item.customer, !!image, prediction);
    row.intent = route.intent;
    if (route.intent !== expected.intent) {
      row.status = "misroute";
      row.reason = "路由到 " + route.intent;
      return row;
    }
    if (
      route.intent === LOG &&
      route.company &&
      !item.customer.includes(route.company) &&
      !route.company.includes(item.customer)
    )
      throw new SkillError("归档客户不匹配");
    const ctx = contextFor(item, route.screenshot);
    const extra = route.intent === LOG ? {} : ctx;
    row.evidence.context = extra;
    const response = await invoke(route.intent, row, item, extra);
    row.evidence.response = response;
    if (expected.intent === LOG) {
      const result = debriefSchema.parse(response.result);
      const name = result.customer_name;
      if (
        name &&
        !item.customer.includes(name) &&
        !name.includes(item.customer)
      )
        throw new SkillError("归档客户不匹配");
      row.slots = scoreSlots(expected, result.extracted_profile_patch);
    } else {
      const result =
        expected.intent === PRE
          ? preVisitSchema.parse(response.result)
          : objectionSchema.parse(response.result);
      row.copy = scoreCopy(item, ctx, result);
    }
    row.status = "success";
  } catch (e) {
    row.status = "error";
    row.reason = e instanceof SkillError ? e.message : "响应无效或执行失败";
  } finally {
    row.durationMs = Math.round(performance.now() - start);
  }
  return row;
}

export async function runModel(
  model: string,
  items: Sample[],
  save: (row: Trial) => void,
  concurrency = 1,
) {
  let failures = 0;
  const queue = Array.from({ length: repeats }, (_, i) =>
    items.map((item) => ({ item, repeat: i + 1 })),
  ).flat();
  let stopped = false;
  async function worker() {
    while (queue.length) {
      const { item, repeat } = queue.shift()!;
      const row = await execute(
        item,
        model,
        repeat,
        stopped ? "连续三次网关故障，停止本模型请求" : undefined,
      );
      save(row);
      if (row.status !== "not_run")
        failures =
          row.status === "error" && row.reason?.includes("HTTP 502")
            ? failures + 1
            : 0;
      if (failures >= 3) stopped = true;
    }
  }
  await Promise.all(Array.from({ length: concurrency }, worker));
}
