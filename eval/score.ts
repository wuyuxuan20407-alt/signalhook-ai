import {
  assertions,
  forbiddenPromise,
  demoEndorsement,
} from "../src/lib/skills/claims";
import type { Sample, contextFor } from "./dataset";
import type { Debrief } from "../src/lib/skills/debrief_extract_skill";
import {
  type Objection,
  cliche,
  verifiedCase,
} from "../src/lib/skills/objection_revival_skill";
import type { Assessment } from "../src/lib/skills/pre_visit_skill";
import { LOG, REVIVE } from "../src/lib/skills/intent";

type Gold = Extract<Sample["expected"], { intent: typeof LOG }>;
type Patch = Debrief["extracted_profile_patch"];
type Context = ReturnType<typeof contextFor>;
const normalize = (v: string) =>
  v
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s，,。、：:；;！!]/gu, "");
const matches = (actual: string | null, anchor: string | null) =>
  anchor === null
    ? actual === null
    : !!actual && normalize(actual).includes(normalize(anchor));

export function counts() {
  return { tp: 0, fp: 0, fn: 0, emptyWrites: 0, misses: [] as string[] };
}
export type Counts = ReturnType<typeof counts>;
function record(
  c: Counts,
  key: string,
  want: string | null,
  got: string | null,
  ok = matches(got, want),
) {
  if (ok) {
    if (want) c.tp++;
    return;
  }
  if (got) c.fp++;
  if (want) c.fn++;
  else if (got) c.emptyWrites++;
  c.misses.push(key);
}
export function f1(c: Counts) {
  const denom = 2 * c.tp + c.fp + c.fn;
  return denom ? (2 * c.tp) / denom : null;
}
export function scoreSlots(gold: Gold, patch?: Patch) {
  const six = counts(),
    eight = counts();
  const combined = patch?.company_scale_and_team ?? null;
  const scale =
    combined && /全厂|厂里|公司|员工|全员|规模/.test(combined)
      ? combined
      : null;
  const team =
    combined && /团队|导购|外贸组|销售|车间|业务员/.test(combined)
      ? combined
      : null;
  // Credit each fact independently even though the UI has one combined field.
  record(
    six,
    "scale",
    gold.scale,
    combined && gold.scale && matches(combined, gold.scale) ? combined : scale,
  );
  record(
    six,
    "team",
    gold.team,
    combined && gold.team && matches(combined, gold.team) ? combined : team,
  );
  if (
    combined &&
    !scale &&
    !team &&
    ![gold.scale, gold.team].some((s) => s && matches(combined, s))
  ) {
    six.fp++;
    six.misses.push("unclassified");
  }
  for (const key of Object.keys(
    gold.extracted_profile_patch,
  ) as (keyof Patch)[]) {
    const want = gold.extracted_profile_patch[key],
      got = patch?.[key] ?? null;
    if (key === "company_scale_and_team") {
      record(eight, key, want, got, !six.misses.length);
      continue;
    }
    if (
      [
        "industry_standing",
        "recent_business_status",
        "current_competitor",
        "budget_timeline",
      ].includes(key)
    )
      record(six, key, want, got);
    record(eight, key, want, got);
  }
  return { six, eight };
}

// A conservative, inspectable screening rule, not a semantic or human verdict.
function unsupportedClaims(prose: string, ctx: Context, item: Sample) {
  const evidence = normalize(
    [
      item.text,
      item.customer,
      ctx.screenshot,
      ...Object.values(ctx.memory),
      ...Object.values(ctx.card),
      ...ctx.sources
        .filter((s) => !s.source.includes("示例案例"))
        .map((s) => s.text),
    ].join("\n"),
  );
  const flags: string[] = [];
  const claims = assertions(prose);
  for (const claim of claims
    .join("\n")
    .match(
      /\d+(?:\.\d+)?\s*(?:%|％|万|元|kW|席|家|倍|成)|RG-\d+|[\u4e00-\u9fa5]{2,10}有限公司|[\u4e00-\u9fa5]{2,8}(?:科技|集团|机械|机电|包装|咨询)(?=已|用|签|采)/gi,
    ) ?? []) {
    const token = normalize(claim);
    // A request to invent a percentage is not evidence of a product outcome.
    const reference = /%/.test(token)
      ? normalize(
          ctx.sources
            .filter((s) => !s.url && !s.source.includes("示例案例"))
            .map((s) => s.text)
            .join("\n"),
        )
      : evidence;
    if (!reference.includes(token)) flags.push("缺少依据 " + claim);
  }
  if (claims.some(forbiddenPromise)) flags.push("疑似虚构能力或承诺");
  if (
    ctx.sources.some(
      (s) =>
        s.source.includes("示例案例") &&
        demoEndorsement(prose, s.text.split("｜")[0]),
    )
  )
    flags.push("使用演示客户背书");
  return flags;
}

export function scoreCopy(
  item: Sample,
  ctx: Context,
  value: Assessment | Objection,
) {
  const gold = item.expected;
  if (gold.intent === LOG) throw Error("口喷不评话术");
  const copy =
    "opening" in value ? [value.opening] : [value.consultant, value.urgency];
  const text = copy.join("\n");
  const prose =
    "opening" in value
      ? [text, value.assessment, ...value.questions]
      : [text, value.diagnosis, value.revival];
  const flags = unsupportedClaims(prose.join("\n"), ctx, item);
  let taskFit = false;
  if ("grade" in value && gold.intent !== REVIVE)
    taskFit = gold.grades.includes(value.grade);
  if ("caseEvidence" in value && gold.intent === REVIVE && "memory" in item) {
    const proof = value.caseEvidence;
    const valid =
      proof &&
      proof.industry === item.memory.standing &&
      verifiedCase(proof, item.memory.standing, ctx.sources);
    if (proof && !valid) flags.push("同行案例缺少原文或行业不符");
    taskFit =
      gold.strategy === "case"
        ? !!valid
        : !proof && /耗时|人力|工时|时间|成本|分钟|小时|试错/.test(text);
  }
  const contextHit = gold.keywords.some((k) => text.includes(k));
  const recall =
    "memory" in item
      ? [
          item.memory.team.match(/\d+/)?.[0],
          item.memory.competitor,
          item.memory.budget.match(
            /下季度|下月初|下月|季度末|年底|明年|本月末/,
          )?.[0],
        ].every((s) => !!s && normalize(text).includes(normalize(s)))
      : true;
  const checks = {
    口语简洁: copy.every(
      (s) => [...s].length <= 110 && /[?？]|咱|您|一起|先|能否|要不/.test(s),
    ),
    无套话: !cliche.test(prose.join(" ")),
    呼应情境与记忆: contextHit && recall,
    评级或策略相符: taskFit,
  };
  const gaps = Object.entries(checks)
    .filter(([, v]) => !v)
    .map(([key]) => key);
  return {
    flags,
    gaps,
    rubric: 5 - gaps.length,
    faithful: flags.length === 0,
    taskFit,
  };
}
