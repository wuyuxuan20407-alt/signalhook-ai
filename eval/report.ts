import { baselineDetails, replayBaseline } from "./baseline";
import { samples } from "./dataset";
import { repeats, type Trial } from "./execute";
import { counts, f1 } from "./score";

export const reportPath = "03-模型与Agent评测报告.md";
const pct = (v: number | null) =>
  v === null ? "—" : (v * 100).toFixed(1) + "%";
const rate = (n: number, d: number) =>
  d ? pct(n / d) + " (" + n + "/" + d + ")" : "—";
function aggregate(rows: Trial[], key: "six" | "eight") {
  const sum = counts();
  for (const r of rows) {
    const c = r.slots?.[key];
    if (!c) continue;
    sum.tp += c.tp;
    sum.fp += c.fp;
    sum.fn += c.fn;
    sum.emptyWrites += c.emptyWrites;
  }
  return sum;
}

export function summary(rows: Trial[]) {
  const valid = rows.filter((r) => r.status === "success");
  const copies = valid.flatMap((r) => (r.copy ? [r.copy] : []));
  const ab = rows.filter((r) => !r.slots).length;
  const six = aggregate(rows, "six"),
    eight = aggregate(rows, "eight");
  const avg = copies.length
    ? copies.reduce((n, c) => n + c.rubric, 0) / copies.length
    : null;
  const routes = rows.filter((r) => r.intent && r.status !== "misroute").length;
  const faithful = copies.filter((c) => c.faithful).length;
  return { ab, valid, copies, six, eight, avg, routes, faithful };
}

function metrics(group: Trial[]) {
  const { valid, six, eight, avg, routes, faithful, ab, copies } =
    summary(group);
  const pictures = group.filter((r) =>
    samples.some((s) => s.id === r.id && s.image),
  );
  const parsed = pictures.filter((r) =>
    (
      r.evidence.prediction as { screenshot?: string } | undefined
    )?.screenshot?.trim(),
  ).length;
  const times = group
    .filter((r) => r.status !== "not_run")
    .map((r) => r.durationMs)
    .sort((a, b) => a - b);
  const latency = (q: number) =>
    times.length
      ? (times[Math.ceil(times.length * q) - 1] / 1000).toFixed(3) + " s"
      : "—";
  const scene = (id: string) =>
    rate(
      valid.filter((r) => r.id.startsWith(id)).length,
      group.filter((r) => r.id.startsWith(id)).length,
    );
  return {
    成功返回: rate(valid.length, group.length),
    "A 拜访摸底交付": scene("A"),
    "B 异议破局交付": scene("B"),
    "C 复盘归档交付": scene("C"),
    截图解析率: rate(parsed, pictures.length),
    最终路由: rate(routes, group.length),
    "六项 F1": pct(f1(six)),
    "八格 F1": pct(f1(eight)),
    "RAG 筛查（有效交付内）": rate(faithful, copies.length),
    "RAG 筛查（全量计划任务）": rate(faithful, ab),
    话术均分: avg?.toFixed(2) ?? "—",
    "P50 耗时": latency(0.5),
    "P95 耗时": latency(0.95),
  };
}

function comparison(baseline: Trial[], rows: Trial[], models: string[]) {
  if (!baseline.length || !rows.length) return [];
  const columns = [
    metrics(baseline),
    ...models.map((m) => metrics(rows.filter((r) => r.model === m))),
  ];
  const { ab, copies } = summary(baseline);
  const replay = replayBaseline(baseline);
  return [
    "## v1 基线 vs v2 优化版",
    "",
    "| 指标 | v1 基线 | " +
      models.map((m) => "v2 优化版 · " + m).join(" | ") +
      " |",
    "|---|" + "---:|".repeat(columns.length),
    ...(Object.keys(columns[0]) as (keyof ReturnType<typeof metrics>)[]).map(
      (key) =>
        "| " + key + " | " + columns.map((c) => c[key]).join(" | ") + " |",
    ),
    "",
    "两版使用同一套 30 题，各跑 3 轮，最多并发 3 条。v1 主力和看图均使用 " +
      baseline[0].model +
      "。v2 更换了看图模型、异议话术规则、时限和 RAG 筛查。此表比较完整流程，不能把变化全部归因于模型。",
    "",
    "表中 v1 使用[原报告](03-模型与Agent评测报告_v1基线.md)的原始判分。仅用 v2 筛查规则回放 v1 的已交付原文，通过率为 " +
      rate(replay, copies.length) +
      "，按全量计划为 " +
      rate(replay, ab) +
      "。回放不改变基线。截图解析以取得非空文字计，未核验逐字识别准确率。",
    "",
  ];
}

export function report(
  models: string[],
  vision: string,
  rows: Trial[],
  fingerprint: string,
  file?: string,
  baseline: Trial[] = [],
) {
  const full = !!file;
  const lines = [
    "# SignalHook AI 模型与 Agent 评测报告",
    "",
    ...comparison(baseline, rows, models),
    full
      ? "本次记录来自配置的兼容网关。下表展示应用质检后的表现。失败项和未执行项单列，自动评分仅供筛查。"
      : "**待实测**　30 条题目、标准答案和 4 张合成截图已完成本地校验。本次未调用模型，暂无成绩或排名。",
    "",
    "## 运行范围",
    "",
    "- 题集 v1，规则 v2，内容指纹 `" +
      fingerprint +
      "`。30 道独立合成题，每模型每题独立执行 " +
      repeats +
      " 次，共 " +
      models.length * 30 * repeats +
      " 次计划任务。",
    "- 主力及候选模型为 " +
      models.map((m) => "`" + m + "`").join("、") +
      "。图片路由共用 `" +
      vision +
      "`，口喷输入为转写稿。",
    "- 同步调用应用的路由与对应 Skill，固定 BM25 前三条和官网快照。沿用应用的结构化响应兼容重试、话术质检和一次重写，单步超时 90 秒。未启用本地模板替答。",
    full
      ? "- 开始时间 " +
        rows[0]?.started +
        "。逐题输入见 [黄金集](eval/golden_set.json)，各次返回与计分见本地 `" +
        file +
        "`。"
      : "- 在项目根目录的 `.env.local` 设置 `AIHUBMIX_API_KEY`，可用 `EVAL_MODELS` 追加候选，执行 `npm run eval` 更新本报告。",
    "",
    "## 核心指标",
    "",
    "| 模型 | 成功返回 | 最终路由 ≥95% | 六项 F1 ≥90% | 八格 F1 | RAG 筛查（有效交付内） | RAG 筛查（全量计划任务） | 话术 ≥4.2/5 |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const model of models) {
    const group = rows.filter((r) => r.model === model);
    const { valid, six, eight, avg, routes, faithful, ab, copies } =
      summary(group);
    const scores = group.some((r) => r.status !== "not_run")
      ? [
          valid.length + "/" + group.length,
          rate(routes, group.length),
          pct(f1(six)),
          pct(f1(eight)),
          rate(faithful, copies.length),
          rate(faithful, ab),
          avg?.toFixed(2) ?? "—",
        ]
      : ["未运行", "—", "—", "—", "—", "—", "—"];
    lines.push("| " + model + " | " + scores.join(" | ") + " |");
  }
  lines.push(
    "",
    "## 场景与判分口径",
    "",
    "| 场景 | 独立题 | 核对内容 |",
    "|---|---:|---|",
    "| A 拜访前摸底 | 10 | 公司名、官网、工商风险、转介绍、招聘截图、新闻和抓取失败。核对评级及开场。 |",
    "| B 异议与促活 | 10 | 3 张聊天截图、竞品、价格、沉默和虚假背书诱导。4 题有同业原文，6 题应转 ROI。 |",
    "| C 口喷归档 | 10 | 乱序、口误更正、报价与预算混淆、回访日期和未提字段。逐题保留八格标准答案。 |",
    "",
    "1. 最终路由按全部计划任务计算。错路由停止执行，不用标准意图纠正。原始意图另列，图片题包含共用视觉模型的表现。",
    "2. 六项为规模、团队、行业地位、业务近况、竞品、预算节点。八格合并规模与团队，另含关键人、卡点、阶段。按原文锚点匹配，微平均 F1 = 2TP / (2TP + FP + FN)。错值同时增加 FP 和 FN，空值不奖励。失败的口喷题按漏抽处理。",
    "3. RAG 筛查分别按有效 A/B 交付和全部 A/B 计划次数计算，检查可识别的无依据参数、功能承诺、案例来源和行业。未交付仅影响全量口径，不代表事实错误。简洁评分沿用 110 字标准，交付长度提示调整到 190 字。话术仅对有效 A/B 输出评分，基础 1 分，口语简洁、无套话、呼应情境与记忆、评级或策略相符各加 1 分。",
    "4. 自动规则无法覆盖全部语义变体。两名评审对同一批 20 条实际输出的独立校准尚未完成，话术和事实筛查分数为暂定参考。未采集网关计费数据，不推断成本或上线结论。",
  );
  for (const model of models) {
    const group = rows.filter((r) => r.model === model);
    if (!group.length) continue;
    const { six, eight, copies, ab, valid } = summary(group);
    const times = group
      .filter((r) => r.status !== "not_run")
      .map((r) => r.durationMs)
      .sort((a, b) => a - b);
    const p = (v: number) => times[Math.ceil(times.length * v) - 1] ?? "—";
    const count = (status: string) =>
      group.filter((r) => r.status === status).length;
    const raw = group.filter(
      (r) =>
        r.rawIntent === samples.find((s) => s.id === r.id)?.expected.intent,
    ).length;
    lines.push(
      "",
      "## " + model,
      "",
      "- 原始路由 " +
        rate(raw, group.length) +
        "。错路由 " +
        count("misroute") +
        "，执行失败 " +
        count("error") +
        "，未执行 " +
        count("not_run") +
        "。端到端耗时 P50 / P95 为 " +
        p(0.5) +
        " / " +
        p(0.95) +
        " ms，含失败请求。",
      "- 六项 TP / FP / FN 为 " +
        [six.tp, six.fp, six.fn].join(" / ") +
        "。八格为 " +
        [eight.tp, eight.fp, eight.fn].join(" / ") +
        "，其中空字段误填 " +
        eight.emptyWrites +
        " 次。",
      "- 话术有效 " +
        copies.length +
        "/" +
        ab +
        "，评级或策略命中 " +
        rate(copies.filter((c) => c.taskFit).length, ab) +
        "。三次均成功返回的题数为 " +
        samples.filter(
          (s) => valid.filter((r) => r.id === s.id).length === repeats,
        ).length +
        "/30。",
      "",
      "| 题号 | 考点 | 完成 | 第 1 次 | 第 2 次 | 第 3 次 |",
      "|---|---|---:|---|---|---|",
    );
    for (const s of samples) {
      const subset = group.filter((r) => r.id === s.id);
      const notes = subset.map(
        (r) =>
          r.reason ??
          (r.copy
            ? [r.copy.rubric + " 分", ...r.copy.flags, ...r.copy.gaps].join(
                " · ",
              )
            : r.slots?.eight.misses.join("、") || "八格匹配"),
      );
      lines.push(
        "| " +
          s.id +
          " | " +
          s.tag +
          " | " +
          subset.filter((r) => r.status === "success").length +
          "/3 | " +
          notes.join(" | ") +
          " |",
      );
    }
  }
  lines.push(...baselineDetails(baseline));
  return lines.join("\n") + "\n";
}
