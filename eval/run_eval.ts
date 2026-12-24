import { loadBaseline } from "./baseline";
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { parseEnv } from "node:util";
import { imageBytes, samples, validate } from "./dataset";
import { models, runModel, visionModel, type Trial } from "./execute";
import { report, reportPath } from "./report";

function fingerprint() {
  const hash = createHash("sha256");
  for (const path of [
    "eval/golden_set.json",
    "eval/dataset.ts",
    "eval/score.ts",
    "eval/execute.ts",
    "eval/run_eval.ts",
    "eval/report.ts",
    "eval/baseline.ts",
    "src/lib/server/gateway.ts",
    "package-lock.json",
    "src/data/seeds.ts",
    "src/lib/rag.ts",
    "src/app/api/skills/route.ts",
    ...[
      "intent",
      "claims",
      "pre_visit_skill",
      "objection_revival_skill",
      "debrief_extract_skill",
    ].map((name) => "src/lib/skills/" + name + ".ts"),
  ])
    hash.update(readFileSync(path));
  for (const item of samples) if (item.image) hash.update(imageBytes(item)!);
  return hash.digest("hex").slice(0, 16);
}

async function main() {
  for (const path of [".env.local", ".env"])
    if (existsSync(path)) process.loadEnvFile(path);
  // A prior single-model shell override must not replace the workspace's vision ID.
  if (existsSync(".env.local")) {
    const local = parseEnv(readFileSync(".env.local", "utf8"));
    process.env.MODEL_VISION_SCREENSHOT =
      local.MODEL_VISION_SCREENSHOT?.trim() || "";
  }
  const args = process.argv.slice(2);
  if (args.length && args.join(" ") !== "--check")
    throw Error("仅支持 --check 或无参数运行");
  validate();
  const baseline = loadBaseline();
  console.log("可比基线记录", baseline.length);
  const ids = models(process.env);
  const vision = models({
    ...process.env,
    MODEL_PRIMARY: visionModel(),
    EVAL_MODELS: "",
  })[0];
  if (ids.includes(vision))
    throw Error(
      "截图视觉模型须与本次文本候选分开，请检查 MODEL_VISION_SCREENSHOT",
    );
  console.log("图片路由及文字提取", vision);
  const version = fingerprint();
  console.log(
    "题集校验通过，A / B / C 各 10 题，4 张截图。候选",
    ids.join(", "),
  );
  if (args.length) return;
  if (!process.env.AIHUBMIX_API_KEY?.trim()) {
    const existing =
      existsSync(reportPath) &&
      !readFileSync(reportPath, "utf8").includes("**待实测**");
    if (!existing) writeFileSync(reportPath, report(ids, vision, [], version));
    console.warn(
      "缺少 AIHUBMIX_API_KEY，未调用网关。" +
        (existing ? "已保留原报告。" : "已生成待实测报告。"),
    );
    process.exitCode = 1;
    return;
  }
  const rows: Trial[] = [];
  mkdirSync("eval/runs", { recursive: true });
  const file =
    "eval/runs/" +
    new Date().toISOString().replace(/[:.]/g, "-") +
    "-" +
    version +
    ".jsonl";
  console.log("逐题证据", file);
  for (const model of ids) {
    await runModel(
      model,
      samples,
      (row) => {
        rows.push(row);
        appendFileSync(file, JSON.stringify(row) + "\n", { mode: 0o600 });
        console.log(model, row.id, row.repeat, row.status, row.reason || "");
      },
      3,
    );
  }
  rows.sort((a, b) => a.repeat - b.repeat || a.id.localeCompare(b.id));
  const markdown = report(ids, vision, rows, version, file, baseline);
  writeFileSync(file + ".md", markdown);
  writeFileSync(file + ".tmp", markdown);
  renameSync(file + ".tmp", reportPath);
  console.log("已生成", reportPath);
  if (rows.some((r) => r.status === "error" || r.status === "not_run"))
    process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : "评测异常");
  process.exitCode = 1;
});
