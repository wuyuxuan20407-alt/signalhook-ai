import { readFileSync } from "node:fs";
import { z } from "zod";
import { sellers } from "../src/data/seeds";
import { bm25, libraryChunks } from "../src/lib/rag";
import { LOG, PRE, REVIVE } from "../src/lib/skills/intent";
import { profileSchema } from "../src/lib/skills/debrief_extract_skill";
import { grades } from "../src/lib/types";
import set from "./golden_set.json";

const required = z.string().trim().min(1);
const base = z.object({
  id: z.string().regex(/^[ABC](0[1-9]|10)$/),
  tag: required,
  seller: z.enum(["crm", "laser"]),
  customer: required,
  text: z.string(),
  image: z
    .string()
    .regex(/^fixtures\/[AB]\d\d\.png$/)
    .optional(),
});
const keywords = z.array(required).min(1);
const schema = z.union([
  base
    .extend({
      snapshot: required.optional(),
      expected: z.object({
        intent: z.literal(PRE),
        grades: z.array(z.enum(grades)).min(1),
        keywords,
        behavior: required,
      }),
    })
    .strict(),
  base
    .extend({
      memory: z.object({
        standing: required,
        team: required,
        competitor: required,
        budget: required,
      }),
      expected: z.object({
        intent: z.literal(REVIVE),
        strategy: z.enum(["case", "roi"]),
        keywords,
      }),
    })
    .strict(),
  base
    .extend({
      expected: z.object({
        intent: z.literal(LOG),
        scale: required.nullable(),
        team: required.nullable(),
        extracted_profile_patch: profileSchema,
        next_action_todo: required.nullable(),
      }),
    })
    .strict(),
]);
export type Sample = z.infer<typeof schema>;
export const samples = z.array(schema).length(30).parse(set);

// Fixed test-only uploads. Production demo examples are deliberately excluded from endorsements.
const documents = {
  crm: "电子元件行业客户成交记录。展会线索重复分配，按邮箱查重后再核对归属，客户签约专业版。",
  laser:
    "机柜加工行业客户成交记录。客户用门板图纸试切，核对节拍和切面后采购 RG-3015。",
};
export function contextFor(item: Sample, screenshot: string | null) {
  const memory = "memory" in item ? item.memory : {};
  const { name, product, price, audience, ...seller } = sellers.find(
    (s) => s.id === item.seller,
  )!;
  const card = { name, product, price, audience };
  const query = [item.text, screenshot, ...Object.values(memory)].join(" ");
  const chunks = [
    ...libraryChunks({ ...card, ...seller }),
    { source: "回访记录.md #1", text: documents[item.seller] },
  ];
  const hits = bm25(query, chunks);
  const sources =
    "snapshot" in item && item.snapshot
      ? [...hits, { source: "官网快照", text: item.snapshot, url: item.text }]
      : hits;
  return { memory, card, sources, screenshot, customer: item.customer };
}
export function imageBytes(item: Sample) {
  return item.image ? readFileSync("eval/" + item.image) : undefined;
}
export function validate() {
  if (samples.filter((s) => s.image).length !== 4)
    throw Error("题集应包含 4 张独立截图");
  const ids = new Set<string>(),
    inputs = new Set<string>();
  for (const item of samples) {
    const { id, expected, text, image } = item;
    const prefix =
      expected.intent === LOG ? "C" : expected.intent === PRE ? "A" : "B";
    const input = JSON.stringify([text, image]);
    if (
      ids.has(id) ||
      inputs.has(input) ||
      !id.startsWith(prefix) ||
      (!text && !image)
    )
      throw Error(id + " 题号、场景或输入重复/无效");
    ids.add(id);
    inputs.add(input);
    if (
      image &&
      (image !== "fixtures/" + id + ".png" ||
        imageBytes(item)?.readUInt32BE() !== 0x89504e47)
    )
      throw Error(id + " 缺少有效截图");
    if (expected.intent === LOG) {
      const {
        scale,
        team,
        extracted_profile_patch: patch,
        next_action_todo,
      } = expected;
      for (const value of [
        scale,
        team,
        ...Object.values(patch),
        next_action_todo,
      ]) {
        if (value && !text.includes(value))
          throw Error(id + " 无原文依据 " + value);
      }
      if (
        [scale, team].some(
          (s) => s && !patch.company_scale_and_team?.includes(s),
        ) ||
        (!scale && !team && patch.company_scale_and_team)
      )
        throw Error(id + " 规模与团队标注不一致");
    }
    if (expected.intent === REVIVE && "memory" in item) {
      const hasCase = contextFor(item, null).sources.some(
        (s) =>
          s.source === "回访记录.md #1" &&
          s.text.includes(item.memory.standing),
      );
      if (hasCase !== (expected.strategy === "case"))
        throw Error(id + " 知识库与策略不一致");
    }
  }
}
