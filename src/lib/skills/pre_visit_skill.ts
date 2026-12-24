import { z } from "zod";
import { grades } from "../types";

export const preVisitPrompt =
  "你负责拜访前摸底备战。依据当前目标客户的公司名、官网、企查查或天眼查工商线索、招聘、微信转介绍或聊天、新闻、截图和已有记录，结合卖家的业务名片及检索原文判断客户业务、买单意愿和是否值得跑一趟。没有官网或抓取失败时仅用现有证据，明确未知项，禁止编造动态或把其他客户的情况套过来。" +
  "grade 取 S 必攻（强匹配且有采购窗口）、A 可切、B 观望（线索不足先核实）、D 劝退省时间（业务完全不对口、疑似空壳或假号直接劝退）。assessment 简短写明依据及行动建议。" +
  "opening 是上门、电话或加微信的口语开场，坦诚销售身份，从对方行业利益或具体业务切入，禁止伪装买家询价、禁止开场裸报高价。D 级只给低成本核实方式。questions 为恰好三个不同的关键摸底问题。产品参数及案例严格引用检索原文并标来源编号，演示案例不能冒充真实成交。";

export const preVisitSchema = z.strictObject({
  grade: z.enum(grades),
  assessment: z.string().trim().min(1).max(360),
  opening: z.string().trim().min(1).max(160),
  questions: z.array(z.string().trim().min(1).max(100)).length(3),
});
export type Assessment = z.infer<typeof preVisitSchema>;
export const gradeLabels = { S: "必攻", A: "可切", B: "观望", D: "劝退省时间" };

export function disqualified(text: string) {
  return /(?:疑似|就是|确认是|查到是|明显是|^)(?:空壳(?:公司)?|假号|虚假公司)|业务完全不(?:搭|匹配|对口|相关)|完全不对口|已注销|已吊销/.test(
    text,
  );
}
export function checkAssessment(value: Assessment, evidence: string) {
  if (disqualified(evidence) && value.grade !== "D")
    return "目标明确不匹配或疑似空壳，改为 D 级并建议先核实";
  if (
    /询价|我想买|我是买家|打算采购|采购你们|多少钱卖|报价|[￥¥]|[0-9一二三四五六七八九十]+万?元/.test(
      value.opening,
    )
  )
    return "不要冒充买家或以报价开场";
  if (new Set(value.questions).size !== 3) return "三个问题必须不同";
}
export function localAssessment(evidence: string, product: string): Assessment {
  const reject = disqualified(evidence);
  const pitch = product.split(/[。；\n]/)[0].slice(0, 32);
  return {
    grade: reject ? "D" : "B",
    assessment: reject
      ? "现有线索提示主体或业务匹配存在风险。先核实经营状态和采购主体，暂缓上门。"
      : "本地规则无法核实实际采购意愿。先确认需求和决策窗口，再决定是否上门。",
    opening: reject
      ? "您好，想先确认一下，贵司目前还有这块业务的负责人吗？"
      : "您好，我们做" +
        pitch +
        "。想请教一下，您团队现在最想省掉哪一步重复工作？",
    questions: [
      "目前这项工作由几个人负责？",
      "现有方案最耗时的环节是什么？",
      "下一次评估采购由谁决定，计划在什么时候？",
    ],
  };
}
