import { existsSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import type { Trial } from "./execute";
import { samples } from "./dataset";
import { scoreCopy } from "./score";

export const baselineFile =
  "eval/runs/2026-12-19T16-52-33-173Z-0199a6cad5000f01.jsonl";

export function loadBaseline(): Trial[] {
  if (!existsSync(baselineFile)) return [];
  const hash = createHash("sha256")
    .update(readFileSync("eval/golden_set.json"))
    .digest("hex");
  if (
    hash !== "cbd6dfbd30738ad8a99b41b63780067cfccfb2868fdda9ef6c3794b45296ffe4"
  )
    throw Error("黄金集与 v1 不一致，不可直接比较");
  const rows: Trial[] = readFileSync(baselineFile, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  if (
    rows.length !== 90 ||
    !samples.every((s) =>
      [1, 2, 3].every((n) => rows.some((r) => r.id === s.id && r.repeat === n)),
    )
  )
    throw Error("v1 基线缺少完整轮次");
  return rows;
}

export function replayBaseline(rows: Trial[]) {
  return rows.filter((row) => {
    if (!row.copy) return false;
    const sample = samples.find((s) => s.id === row.id)!;
    const { context, response } = row.evidence as {
      context: Parameters<typeof scoreCopy>[1];
      response: { result: Parameters<typeof scoreCopy>[2] };
    };
    return scoreCopy(sample, context, response.result).faithful;
  }).length;
}

export function baselineDetails(rows: Trial[]) {
  if (!rows.length) return [];
  const lines = [
    "",
    "## v1 异议破局逐轮排查",
    "",
    "原始记录来自 `" +
      baselineFile +
      "`。下表按题号和轮次列出端到端耗时。括号里是收到的上游响应数，所有已记录的上游 HTTP 状态均为 200。",
    "",
    "| 题号 | 第 1 次 | 第 2 次 | 第 3 次 |",
    "|---|---|---|---|",
  ];
  for (const s of samples.filter((s) => s.id.startsWith("B"))) {
    const notes = rows
      .filter((r) => r.id === s.id)
      .sort((a, b) => a.repeat - b.repeat)
      .map((r) => {
        const cause = r.reason?.includes("422")
          ? "422 质检"
          : r.reason?.includes("502")
            ? "502 疑似超时"
            : (r.reason ?? "交付");
        const count = (r as Trial & { calls: unknown[] }).calls.length;
        return (
          cause +
          " · " +
          (r.durationMs / 1000).toFixed(1) +
          " s（" +
          count +
          "）"
        );
      });
    lines.push("| " + s.id + " | " + notes.join(" | ") + " |");
  }
  lines.push(
    "",
    "- 14 次 422 均记录到路由、首稿和重写三次上游返回，第二次质检仍未通过。旧日志没有被拒原文或命中规则，不能确定每题是字数、措辞、记忆还是事实校验触发。另行复查 B02 时曾观察到首稿超过 110 字。",
    "- 10 次 502 均记录到路由和首个场景请求返回，耗时 61.5–66.3 秒。与后续请求耗尽 60 秒预算相符。缺少异常类型，无法区分重写或 JSON 兼容重试超时，也无法排除网络故障。",
    "- 另有 3 次截图文字为空，1 次错路由。v2 在每步记录请求模型、状态、耗时以及质检结果，超时单列 504。",
  );
  return lines;
}
