import { z } from "zod";
import { assertions, forbiddenPromise, demoEndorsement } from "./claims";
import type { Source } from "../research";
import type { Customer } from "../types";

export const objectionPrompt =
  "只返回一个 JSON 对象。两条微信各用一两句，目标每条 40–80 字，最多 190 字。diagnosis 和 revival 各一句，分别不超过 60 字。不加小标题、分点、内部分析或额外字段。" +
  "你负责异议破局与微信促活。先读客户长期记忆中的团队、竞品、预算节点和卡点，再结合本次异议原话、截图中的双方发言、卖家资料与检索切片。诊断潜台词时说明不确定之处。" +
  "输出两条可直接复制的短微信。consultant 是温和顾问式，urgency 是同行焦虑刺激式，用机会成本提醒，不恐吓不编同行。两条合起来须自然呼应已有团队人数、竞品名称与预算时间，保留关键数字和原词。revival 是具体的低门槛二次激活建议。" +
  "只有同业成交案例可以引用。caseEvidence 提供检索切片原始 source、同时出现在客户资料和切片的具体行业原词 industry、从该切片逐字摘录的一句 quote。没有可靠匹配就填 null。样例不可作为真实客户背书。" +
  "话术不写案例客户名、百分比或编造数据。无同行案例时必须用人力、时间或试错成本做 ROI 算账，先向客户询问真实数据。禁用赋能、抓手、生态、祝您商祺、绝对对您有帮助等套话，不写大段说教。";

const short = z.string().trim().min(1).max(2000);
export const objectionSchema = z.strictObject({
  diagnosis: short,
  consultant: short,
  urgency: short,
  revival: short,
  caseEvidence: z
    .strictObject({
      source: z.string(),
      industry: z.string().min(2),
      quote: z.string().min(5).max(160),
    })
    .nullable(),
});
export type Objection = z.infer<typeof objectionSchema>;
export type Memory = Partial<
  Pick<
    Customer,
    | "team"
    | "competitor"
    | "budget"
    | "kp"
    | "blocker"
    | "status"
    | "standing"
    | "need"
    | "style"
    | "tier"
    | "next"
    | "stage"
  >
>;
export const cliche =
  /赋能|抓手|生态|祝(?:您)?商祺|绝对对您有帮助|一定对您有帮助|尊敬的客户|携手共赢|诚挚邀请/;
export const roi =
  "先问每周重复工作耗时和参与人数。每月可省成本 ≈ 每人每周可省工时 × 人数 × 4 × 小时成本，再扣掉切换和培训成本。";
export function verifiedCase(
  proof: Objection["caseEvidence"],
  facts: string,
  sources: Source[],
) {
  if (
    !proof ||
    !facts.includes(proof.industry) ||
    /^(公司|行业|客户|团队|企业|销售|业务|产品|服务|管理|系统|软件|方案|市场|预算)$/.test(
      proof.industry,
    )
  )
    return null;
  const source = sources.find(
    (s) =>
      s.source === proof.source &&
      !s.url &&
      !s.source.includes("业务名片") &&
      !s.source.includes("示例案例") &&
      s.text.includes(proof.industry) &&
      s.text.includes(proof.quote) &&
      /成交|签约|采购了|落地|案例|客户实绩/.test(s.text),
  );
  return source ? proof : null;
}
function competitorName(value?: string) {
  return value
    ?.split(/[，,（(、。]/)[0]
    .replace(
      /^.*?(?:现在用的?|目前用的?|在用的?|用的是|一直用|使用|用着)\s*/,
      "",
    )
    .replace(/\s*(?:凑合|还行|勉强|觉得).*$/, "")
    .trim();
}
function anchors(memory: Memory) {
  const team = memory.team
    ?.match(
      /(?:销售|导购|团队|外贸|员工)?(?:团队)?\s*[\d一二三四五六七八九十百千两]+(?:余|多|来)?\s*(?:人|名|位|个)/g,
    )
    ?.at(-1);
  const competitor = competitorName(memory.competitor);
  const budget = memory.budget?.match(
    /(?:这|本|下|上|今|明|年|第[一二三四]|[0-9]+)(?:个)?(?:月|周|季度|年|日|号)(?:初|底|中|末)?|季度末|年底/,
  )?.[0];
  return [
    team?.match(/[\d一二三四五六七八九十百千两]+/)?.[0],
    competitor?.slice(0, 20),
    budget,
  ].filter((s): s is string => !!s);
}
export function reviewObjection(
  value: Objection,
  memory: Memory,
  facts: string,
  sources: Source[],
) {
  const { consultant, urgency, diagnosis, revival, caseEvidence } = value;
  const copy = consultant + " " + urgency;
  const prose = [consultant, urgency, diagnosis, revival].join("\n");
  const blocked: string[] = [],
    warnings: string[] = [];
  if (![consultant, urgency, diagnosis, revival].every((s) => s?.trim()))
    blocked.push("回复字段为空");
  if (caseEvidence && !verifiedCase(caseEvidence, facts, sources))
    blocked.push("同行案例无对应的同行业原文，请移除引用并改用工时核算");
  if (
    sources.some(
      (s) =>
        s.source.includes("示例案例") &&
        demoEndorsement(prose, s.text.split("｜")[0]),
    )
  )
    blocked.push("请勿将演示客户作为真实背书");
  const claims = assertions(prose);
  if (claims.some(forbiddenPromise))
    blocked.push("删除未经证实的产品能力或效果保证");
  if (
    claims.some((s) =>
      /百分之|[％%]|已有.{0,8}家.{0,8}(?:购买|签约|成交)|(?:同行|客户|公司|科技|机电|机械|集团|实业|包装).{0,12}(?:已经|成功|已)(?:采购|签约|成交|购买)/.test(
        s,
      ),
    )
  )
    blocked.push("删除未经证实的比例或成交背书");
  const evidence = [
    facts,
    ...sources
      .filter((s) => !s.url && !s.source.includes("示例案例"))
      .map((s) => s.text),
  ]
    .join("\n")
    .replace(/\s/g, "");
  if (
    claims.some((s) =>
      (
        s.match(
          /RG-\d+|\d+(?:\.\d+)?\s*(?:万元|元|kW|席|倍|成)|[\u4e00-\u9fa5]{2,12}有限公司/gi,
        ) ?? []
      ).some((n) => !evidence.includes(n.replace(/\s/g, ""))),
    )
  )
    blocked.push("删除无依据的参数、价格或公司名称");

  if (cliche.test(prose)) warnings.push("删除客服套话");
  if ([consultant, urgency].some((s) => [...s].length > 190))
    warnings.push("单条微信请缩短到 190 字以内");
  if (consultant === urgency) warnings.push("两条微信语气应有所区别");
  if (
    !caseEvidence &&
    !/耗时|人力|成本|工时|时间|几小时|多少小时|分钟|试错|少花|省时/.test(copy)
  )
    warnings.push("优先从人力或时间成本切入");
  if (
    anchors(memory).some(
      (s) => !copy.replace(/\s/g, "").includes(s.replace(/\s/g, "")),
    )
  )
    warnings.push("建议呼应团队、竞品与预算节点");
  return { blocked, warnings, polish: cliche.test(prose) };
}

// Advisory feedback for callers that only need the first issue.
export function checkObjection(...args: Parameters<typeof reviewObjection>) {
  const { blocked, warnings } = reviewObjection(...args);
  return blocked[0] ?? warnings[0];
}
export function localObjection(memory: Memory): Objection {
  const safe = (v?: string) =>
    v && !cliche.test(v) ? v.split(/[。；\n]/)[0].slice(0, 28) : "";
  const team = safe(memory.team),
    competitor = safe(competitorName(memory.competitor)),
    budget = safe(memory.budget);
  const contact =
    safe(memory.kp)?.match(/[\u4e00-\u9fa5](?:总|经理|主任|老板)/)?.[0] ||
    "您好";
  return {
    diagnosis: "先确认对方更在意价格，还是更换方案的时间成本。不要急着降价。",
    consultant:
      contact +
      "，" +
      (competitor ? "咱们现在用" + competitor + "，" : "") +
      "哪一步最费时间？我可以拿一次实际记录，帮您算算换方案值不值。",
    urgency:
      (team ? "咱们这边" + team + "，" : "") +
      "重复工作累积起来可能比想象中更费人力。" +
      (budget ? "考虑到" + budget + "，" : "") +
      "要不先拿一周的记录对一下工时？",
    revival: "发一张空白工时对比表，约对方选一条实际记录一起核算。",
    caseEvidence: null,
  };
}
