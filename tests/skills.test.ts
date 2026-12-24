import { test } from "node:test";
import assert from "node:assert/strict";
import { exampleFor, initialWorkspace, sellers } from "../src/data/seeds";
import { localConfig, defaults } from "../src/lib/settings";
import { retrieve, libraryChunks } from "../src/lib/rag";
import { answer } from "../src/lib/conversation";
import {
  applyDebrief,
  grounded,
  localDebrief,
  debriefSchema,
} from "../src/lib/skills/debrief_extract_skill";
import {
  LOG,
  PRE,
  REVIVE,
  localRoute,
  resolveRoute,
} from "../src/lib/skills/intent";
import {
  checkObjection,
  localObjection,
  verifiedCase,
} from "../src/lib/skills/objection_revival_skill";
import { POST } from "../src/app/api/skills/route";
import type { Message } from "../src/lib/types";

const [customer, alt] = initialWorkspace.customers;
const seller = sellers[0];
const reply: Message = { role: "assistant", text: "", time: "14:00" };
const sample = exampleFor(customer);
const instruction = "刚从宏达机械出来，销售团队26人，嫌报价太贵，没提预算。";
const patch = localDebrief(instruction, customer.name);
const settings = { AIHUBMIX_API_KEY: "test-key" };
function request(body: object) {
  return POST(
    new Request("http://localhost/api/skills", {
      method: "POST",
      body: JSON.stringify({ settings, ...body }),
    }),
  );
}
function completion(value: unknown) {
  return Response.json({
    id: "response",
    model: "qa",
    created: 1,
    object: "chat.completion",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: JSON.stringify(value) },
      },
    ],
  });
}
test("distinguish pre-visit clues, refusal, debrief and unrelated questions", () => {
  for (const clue of [
    "https://example.org",
    "天眼查显示经营正常",
    "招聘外贸经理",
    "云帆科技",
    "微信转介绍，准备拜访",
  ])
    assert.equal(localRoute(clue, customer.name).intent, PRE);
  assert.equal(
    localRoute("刚见完王总，他嫌贵，怎么回？", customer.name).intent,
    REVIVE,
  );
  assert.equal(localRoute("没回微信已经三天", customer.name).intent, REVIVE);
  assert.equal(localRoute(sample, customer.name).intent, LOG);
  assert.equal(localRoute("基础版价格", customer.name).intent, "GENERAL");
  const wrong = { intent: LOG, company: null, screenshot: null } as const;
  for (const text of [
    "如果客户嫌贵，怎么回？",
    "不要记档，刚拜访完",
    "别更新客户档案",
    "怎么复盘刚才的拜访？",
    "复盘一下，客户嫌贵怎么回？",
  ])
    assert.notEqual(
      resolveRoute(text, customer.name, false, wrong).intent,
      LOG,
    );
  assert.notEqual(
    resolveRoute("帮我归档", customer.name, true, wrong).intent,
    LOG,
  );
});
test("unknown companies cannot overwrite the active customer, and a budget amount differs from a quote", () => {
  const text = "刚从远航电子出来，预算三万元，团队20人。";
  const data = localDebrief(text, customer.name);
  assert.equal(localRoute(text, customer.name).company, "远航电子");
  assert.equal(data.extracted_profile_patch.budget_timeline, "预算三万元");
  assert.deepEqual(
    applyDebrief(customer, customer, text, data, reply).fields,
    [],
  );
  assert.equal(
    localDebrief("下周发预算表，报价三万元", customer.name)
      .extracted_profile_patch.budget_timeline,
    null,
  );
});
test("eight required slots, no fabricated or copied old facts, missing fields preserve memory", () => {
  const data = structuredClone(patch);
  assert.equal(Object.keys(data.extracted_profile_patch).length, 8);
  assert.equal(data.extracted_profile_patch.budget_timeline, null);
  data.extracted_profile_patch.budget_timeline = "下月初审批预算";
  data.extracted_profile_patch.industry_standing = "销售团队26人";
  data.extracted_profile_patch.deal_stage = "已成交";
  data.extracted_profile_patch.current_competitor = customer.competitor!;
  const checked = grounded(instruction, data);
  assert.deepEqual(checked, patch);
  assert.equal(
    debriefSchema.safeParse({ ...patch, extra: true }).success,
    false,
  );
  assert.equal(
    debriefSchema.safeParse({ ...patch, extracted_profile_patch: {} }).success,
    false,
  );
  const result = applyDebrief(customer, customer, instruction, data, reply);
  assert.deepEqual(result.fields, ["team", "blocker"]);
  assert.equal(result.customer.stage, customer.stage);
  assert.equal(result.customer.competitor, customer.competitor);
  assert.equal(result.customer.next, customer.next);
  assert.match(result.reply.text, /本次拜访尚未摸清.*预算与采购节点/);
});
test("keep manual edits, reject a mismatched customer, never reapply unchanged fields", () => {
  const edited = { ...customer, team: "人工核实 25 人" };
  const result = applyDebrief(customer, edited, instruction, patch, reply);
  assert.equal(result.customer.team, edited.team);
  assert.deepEqual(result.fields, ["blocker"]);
  assert.deepEqual(
    applyDebrief(customer, alt, instruction, patch, reply).fields,
    [],
  );
  assert.deepEqual(
    applyDebrief(alt, alt, instruction, patch, reply).fields,
    [],
  );
  const merged = applyDebrief(
    customer,
    customer,
    instruction,
    patch,
    reply,
  ).customer;
  assert.deepEqual(
    applyDebrief(merged, merged, instruction, patch, reply).fields,
    [],
  );
});
test("editable sample and a different visit both use the normal extraction path", async () => {
  for (const text of [
    sample,
    sample.replace("十几个", "22人") + "目前已签约。",
  ]) {
    const msg = await answer({
      customer,
      seller,
      settings: defaults,
      config: localConfig,
      chunks: [],
      message: { ...reply, role: "user", text },
      search: false,
      progress: () => {},
    });
    const result = applyDebrief(customer, customer, text, msg.debrief!, msg);
    assert.equal(result.customer.kp, "王总");
    assert.ok(
      result.fields.includes("standing") &&
        result.fields.includes("next") &&
        result.fields.includes("draft"),
    );
    if (text === sample) assert.equal(result.customer.stage, customer.stage);
    else {
      assert.equal(result.customer.stage, "已成交");
      assert.match(result.customer.team!, /22人/);
    }
  }
});
test("closed-book case requires a real matching passage; reject unsupported claims and long replies", async () => {
  const proof = {
    source: "合同案例.md #1",
    industry: "激光设备",
    quote: "已签约专业版",
  };
  const sources = [{ source: proof.source, text: "激光设备企业已签约专业版" }];
  assert.equal(verifiedCase(proof, customer.standing!, sources), proof);
  assert.equal(verifiedCase(proof, "家居", sources), null);
  assert.equal(
    verifiedCase({ ...proof, quote: "节省90%" }, customer.standing!, sources),
    null,
  );
  const hits = await retrieve(
    "外贸",
    libraryChunks(seller),
    seller.id,
    defaults,
    false,
  );
  const copy = localObjection(customer);
  assert.ok(
    checkObjection(
      { ...copy, consultant: "我方为您赋能" },
      customer,
      "",
      hits.sources,
    ),
  );
  assert.ok(
    checkObjection(
      { ...copy, consultant: "太长了".repeat(50) },
      customer,
      "",
      hits.sources,
    ),
  );
});
test("debrief prompt excludes customer memory and RAG; non-verbatim data becomes null", async (t) => {
  let prompt = "";
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      prompt = JSON.stringify(body.messages);
      assert.equal(body.response_format.type, "json_schema");
      assert.equal(body.response_format.json_schema.strict, true);
      return completion({
        ...patch,
        extracted_profile_patch: {
          ...patch.extracted_profile_patch,
          budget_timeline: "9月批预算",
        },
      });
    },
  );
  const response = await request({
    task: LOG,
    text: instruction,
    memory: { budget: "9月批预算" },
    sources: [{ source: "案例", text: "过去的假设" }],
  });
  assert.equal(response.status, 200);
  assert.doesNotMatch(prompt, /9月批预算|过去的假设/);
  assert.equal(
    (await response.json()).result.extracted_profile_patch.budget_timeline,
    null,
  );
});
test("quality gate rewrites jargon before exposing any copy", async (t) => {
  const replies = [
    { ...localObjection({}), consultant: "赋能生态" },
    { ...localObjection({}) },
  ];
  const mock = t.mock.method(globalThis, "fetch", async () =>
    completion(replies.shift()),
  );
  const response = await request({ task: REVIVE, text: "报价高，怎么回？" });
  const json = await response.json();
  assert.equal(mock.mock.callCount(), 2);
  assert.equal(json.rewritten, true);
  assert.doesNotMatch(JSON.stringify(json), /赋能|生态/);
});
test("screenshot interpretation informs RAG and primary skill; seller profile and memory are supplied", async (t) => {
  const seen: string[] = [];
  const originalFetch = async (
    url: string,
    init: RequestInit,
  ): Promise<Response> => {
    const body = JSON.parse(String(init.body));
    if (url === "/api/skills") return request(body);
    if (url === "/api/embeddings") return new Response(null, { status: 502 });
    const prompt = JSON.stringify(body.messages);
    seen.push(body.model);
    if (body.model === "gpt-4o-mini") {
      assert.match(prompt, /image_url/);
      return completion({
        intent: REVIVE,
        company: null,
        screenshot: "王总说现有系统基本够用，没必要换",
      });
    }
    assert.match(prompt, /现有系统基本够用/);
    assert.ok(
      prompt.includes(customer.team!) &&
        prompt.includes(customer.competitor!) &&
        prompt.includes(seller.product),
    );
    assert.match(prompt, /业务名片|示例案例/);
    return completion(localObjection(customer));
  };
  t.mock.method(globalThis, "fetch", originalFetch);
  const result = await answer({
    customer,
    seller,
    config: localConfig,
    settings: { ...defaults, ...settings },
    chunks: libraryChunks(seller),
    message: { ...reply, role: "user", images: ["data:image/png;base64,YQ=="] },
    search: false,
    progress: () => {},
  });
  assert.deepEqual(seen, ["gpt-4o-mini", defaults.MODEL_PRIMARY]);
  assert.equal(result.copies?.length, 2);
  assert.match(result.text, /小时成本/);
});
test("pre-visit checks require D for a suspected shell and return three discovery questions", async (t) => {
  let attempt = 0;
  const model = t.mock.method(globalThis, "fetch", async () =>
    completion({
      grade: attempt++ ? "D" : "A",
      assessment: "请核实主体",
      opening: "请问业务负责人是哪位？",
      questions: ["谁负责？", "有多少人？", "何时采购？"],
    }),
  );
  const res = await request({ task: PRE, text: "疑似空壳公司，值得去吗？" });
  assert.equal((await res.json()).result.grade, "D");
  assert.equal(model.mock.callCount(), 2);
});
test("recording a stage is distinct from requesting objection advice", () => {
  const route = { intent: LOG, company: null, screenshot: null } as const;
  assert.equal(
    resolveRoute(
      "刚拜访完工厂，客户嫌贵，当前待破局。",
      customer.name,
      false,
      route,
    ).intent,
    LOG,
  );
  assert.equal(
    resolveRoute("客户嫌贵，怎么破局？", customer.name, false, route).intent,
    REVIVE,
  );
});

test("B delivers long but grounded replies and logs advice without a second call", async (t) => {
  const draft = {
    ...localObjection({}),
    consultant: "您看先算这周的工时吗？".repeat(19),
  };
  const api = t.mock.method(globalThis, "fetch", async () => completion(draft));
  const response = await request({
    task: REVIVE,
    text: "贵了",
    memory: { competitor: "某客 CRM" },
  });
  const data = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.result.consultant, draft.consultant);
  assert.match(data.diagnostics.checks[0].warnings.join(" "), /190/);
  assert.equal(api.mock.callCount(), 1);
});
test("B refuses explicit promises and records each rejected attempt", async (t) => {
  const draft = {
    ...localObjection({}),
    consultant: "客户问能否多切五成？我们保证每天多切五成！",
  };
  t.mock.method(globalThis, "fetch", async () => completion(draft));
  const response = await request({ task: REVIVE, text: "嫌贵" });
  assert.equal(response.status, 422);
  const data = await response.json();
  assert.equal(data.diagnostics.checks.length, 2);
  assert.match(data.error, /保证/);
  assert.equal(data.result, undefined);
});
test("B returns 422 for unusable structured content and never passes it to the client", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    completion({ ...localObjection({}), consultant: " " }),
  );
  const response = await request({ task: REVIVE, text: "嫌贵" });
  assert.equal(response.status, 422);
  assert.match((await response.json()).error, /结构/);
});
test("failed style polish keeps only a safe original", async (t) => {
  const draft = { ...localObjection({}), diagnosis: "口头说赋能没用。" };
  const replies = [draft, { ...draft, urgency: "保证提升66%" }];
  t.mock.method(globalThis, "fetch", async () => completion(replies.shift()));
  const response = await request({ task: REVIVE, text: "嫌贵" });
  const data = await response.json();
  assert.equal(data.retained, true);
  assert.deepEqual(data.result, draft);
});
