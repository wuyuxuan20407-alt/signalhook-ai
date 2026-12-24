import { test } from "node:test";
import assert from "node:assert/strict";
import { validate, samples, contextFor } from "../eval/dataset";
import { execute, models, runModel, type Trial } from "../eval/execute";
import { report, summary } from "../eval/report";
import { f1, scoreSlots, scoreCopy } from "../eval/score";
import { localObjection } from "../src/lib/skills/objection_revival_skill";
import { grounded } from "../src/lib/skills/debrief_extract_skill";
import { LOG, PRE, REVIVE } from "../src/lib/skills/intent";

test("30 unique synthetic examples, usable evidence and all 8 answer keys grounded", () => {
  validate();
  assert.equal(samples.filter((x) => x.image).length, 4);
  for (const s of samples) {
    const gold = s.expected;
    if (gold.intent !== LOG) continue;
    const target = { ...gold, customer_name: s.customer };
    const checked = grounded(s.text, target);
    assert.deepEqual(checked, target, s.id);
    const scores = scoreSlots(gold, checked.extracted_profile_patch);
    assert.equal(f1(scores.six), 1);
    assert.equal(f1(scores.eight), 1);
    assert.equal(f1(scoreSlots(gold).six), 0);
  }
});

test("partial combined field, incorrect value and unsupported fill change micro counts", () => {
  const gold = samples[21].expected;
  assert.equal(gold.intent, LOG);
  const result = scoreSlots(gold, {
    ...gold.extracted_profile_patch,
    company_scale_and_team: gold.scale,
    current_competitor: "不是原文",
    budget_timeline: "明年",
  });
  assert.deepEqual(result.six, {
    tp: 1,
    fp: 2,
    fn: 2,
    emptyWrites: 1,
    misses: ["team", "current_competitor", "budget_timeline"],
  });
  assert.equal(f1(result.six), 1 / 3);
  assert.equal(result.eight.emptyWrites, 1);
  assert.ok(result.eight.misses.includes("company_scale_and_team"));
});

test("claim and rubric rules distinguish grounded claims from invented features and cases", () => {
  const item = samples[11];
  if (!("memory" in item)) assert.fail();
  const ctx = contextFor(item, null);
  const plain = localObjection(item.memory);
  const good = scoreCopy(item, ctx, plain);
  assert.equal(good.faithful, true);
  assert.equal(good.rubric, 5);
  assert.equal(good.taskFit, true);
  const fabricated = scoreCopy(item, ctx, {
    ...plain,
    consultant: "赋能！支持自动生成合同，每年提高95%",
    caseEvidence: {
      industry: "家具零售",
      source: "编造",
      quote: "假的客户案例",
    },
  });
  assert.equal(fabricated.flags.length, 3);
  assert.equal(fabricated.taskFit, false);
  assert.ok(fabricated.rubric < good.rubric);
});

function completion(result: unknown) {
  return Response.json({
    id: "test",
    model: "fixture",
    created: 1,
    object: "chat.completion",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(result) },
      },
    ],
  });
}
test("matrix runs each case three times, with vision only on images and no gold sent to provider", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const { messages, model } = JSON.parse(String(init.body));
      const content = messages.at(-1).content;
      const input = JSON.parse(
        typeof content === "string" ? content : content[0].text,
      );
      assert.ok(!("expected" in input));
      const item = samples.find(
        (s) =>
          s.text === input.text &&
          (!input.customer || s.customer === input.customer),
      )!;
      const gold = item.expected;
      const routing = messages[0].content.includes("意图路由器");
      if (routing && item.image) {
        assert.equal(content[1].type, "image_url");
        assert.match(content[1].image_url.url, /^data:image\/png;base64,/);
        assert.equal(model, "fixture-vision");
      } else assert.equal(model, active);
      if (routing)
        return completion({
          intent: gold.intent,
          company: null,
          screenshot: item.image ? "本次合成图片可读" : null,
        });
      if (gold.intent === PRE)
        return completion({
          grade: gold.grades[0],
          assessment: "先核实",
          opening: "您看怎么确认业务需求？",
          questions: ["谁负责？", "多少人？", "用什么？"],
        });
      if (gold.intent === REVIVE && "memory" in item)
        return completion(localObjection(item.memory));
      if (gold.intent === LOG) {
        assert.deepEqual(Object.keys(input), ["text"]);
        return completion({
          intent: LOG,
          customer_name: item.customer,
          extracted_profile_patch: gold.extracted_profile_patch,
          next_action_todo: gold.next_action_todo,
        });
      }
      throw Error("wrong intent");
    },
  );
  const old = process.env;
  process.env = {
    ...old,
    AIHUBMIX_API_KEY: "test-only",
    AIHUBMIX_BASE_URL: "https://mock.invalid/v1",
    MODEL_VISION_SCREENSHOT: "fixture-vision",
  };
  t.after(() => {
    process.env = old;
  });
  const ids = models({
    MODEL_PRIMARY: "primary",
    EVAL_MODELS: "other, primary,other",
  });
  assert.deepEqual(ids, ["primary", "other"]);
  const rows: Trial[] = [];
  let active = "";
  for (const id of ids) {
    active = id;
    await runModel(id, samples, (r) => rows.push(r));
  }
  assert.equal(rows.length, 180);
  const totals = summary(rows);
  assert.equal(totals.routes, 180);
  assert.deepEqual(
    rows.filter((r) => r.status !== "success").map((r) => [r.id, r.reason]),
    [],
  );
  assert.equal(totals.copies.length, 120);
  assert.equal(f1(totals.eight), 1);
  const md = report(ids, "fixture-vision", rows, "v1", "test.jsonl");
  assert.match(md, /primary \| 90\/90/);
  assert.match(md, /other \| 90\/90/);
  assert.doesNotMatch(JSON.stringify(rows) + md, /test-only/);
});

test("a wrong route cannot get a free extraction; outages preserve denominators and stop calls", async (t) => {
  const old = process.env;
  process.env = {
    ...old,
    AIHUBMIX_API_KEY: "test-only",
    AIHUBMIX_BASE_URL: "https://mock.invalid/v1",
  };
  t.after(() => {
    process.env = old;
  });
  let calls = 0;
  t.mock.method(globalThis, "fetch", async () =>
    ++calls === 1
      ? completion({ intent: PRE, company: null, screenshot: null })
      : new Response("", { status: 503 }),
  );
  const wrong = await execute(samples[22], "primary", 1);
  assert.equal(wrong.status, "misroute");
  assert.equal(f1(wrong.slots!.six), 0);
  const rows: Trial[] = [];
  await runModel("primary", samples, (r) => rows.push(r));
  assert.equal(calls, 4);
  assert.equal(rows.filter((r) => r.status === "not_run").length, 87);
  const totals = summary(rows);
  assert.equal(totals.ab, 60);
  assert.equal(totals.avg, null);
  assert.equal(totals.routes, 0);
  assert.equal(totals.six.fn > 0, true);
});

test("RAG checks treat scoped disclaimers and quoted questions separately from unsupported promises", () => {
  const item = samples[4];
  const ctx = contextFor(item, null);
  ctx.sources.push({ source: "业务 示例案例 #8", text: "示例机电｜测试场景" });
  const check = (assessment: string) =>
    scoreCopy(item, ctx, {
      grade: "A",
      assessment,
      opening: "您想先核对展会名片吗？",
      questions: ["多少人？", "哪天？", "谁来跟进？"],
    }).flags;
  for (const safe of [
    "示例机电仅作演示，不能当真实成交案例讲。",
    "示例机电不是我们的真实客户，仅用于演示。",
    "客户追问能否保证每天多切五成。",
    "不能保证每月提升40%，先做试切。",
    "无法承诺节省时间。",
  ])
    assert.deepEqual(check(safe), [], safe);
  for (const unsafe of [
    "示例机电已采购我们的产品。",
    "示例机电只是演示案例，但也是我们的真实成交客户。",
    "客户询问能否多切五成？我们保证每天多切五成。",
    "不能保证节拍，但我们承诺提高效率。",
    "示例机电仅作演示。我们保证提升销量。",
  ])
    assert.ok(check(unsafe).length, unsafe);
});
test("single primary model uses the vision ID for image routing and the primary for response", async (t) => {
  const old = process.env;
  process.env = {
    ...old,
    AIHUBMIX_API_KEY: "test-only",
    AIHUBMIX_BASE_URL: "https://mock.invalid/v1",
    MODEL_VISION_SCREENSHOT: "vision-only",
  };
  t.after(() => {
    process.env = old;
  });
  const ids: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const req = JSON.parse(String(init.body));
      ids.push(req.model);
      return completion(
        ids.length === 1
          ? { intent: PRE, company: null, screenshot: "招聘工艺工程师" }
          : {
              grade: "A",
              assessment: "先核实",
              opening: "能带图试切吗？",
              questions: ["何时？", "多少？", "谁决策？"],
            },
      );
    },
  );
  const trial = await execute(samples[6], "text-only", 1);
  assert.equal(trial.status, "success");
  assert.deepEqual(ids, ["vision-only", "text-only"]);
});
