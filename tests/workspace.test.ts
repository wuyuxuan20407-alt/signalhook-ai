import { test } from "node:test";
import assert from "node:assert/strict";
import { initialWorkspace } from "../src/data/seeds";
import {
  companyCustomers,
  migrateWorkspace,
  nameTaken,
  selectCompanyCustomer,
} from "../src/lib/workspace";
import { defaults, hubSettings } from "../src/lib/settings";
import { retrieve } from "../src/lib/rag";

test("legacy seeds keep edits, custom customers inherit active company and migration is stable", () => {
  const legacy = structuredClone(initialWorkspace);
  legacy.customerId = "hongda";
  legacy.customers[0].name = "修改过的公司";
  legacy.customers.push({
    ...legacy.customers[1],
    id: "custom",
    name: "旧客户",
  });
  const input = JSON.parse(
    JSON.stringify(legacy, (key, value) =>
      key === "sellerId" && value !== undefined ? undefined : value,
    ),
  );
  input.sellerId = "crm";
  input.customers[0].messages[1].intent = "口喷归档";
  input.customers[0].messages[0].text = "原话口喷";
  const result = migrateWorkspace(input);
  assert.equal(result.customerId, "yunfan");
  assert.deepEqual(
    companyCustomers(result).map((c) => c.id),
    ["yunfan", "senyuan", "custom"],
  );
  const laser = selectCompanyCustomer({ ...result, sellerId: "laser" });
  assert.equal(laser.customerId, "hongda");
  const [record] = companyCustomers(laser);
  assert.equal(record.name, "修改过的公司");
  assert.equal(record.messages[1].intent, "复盘归档");
  assert.equal(record.messages[0].text, "原话口喷");
  assert.deepEqual(migrateWorkspace(result), result);
});
test("duplicate names and deletion fallbacks are scoped to the selected company", () => {
  assert.equal(nameTaken(initialWorkspace, "宏达机械"), false);
  assert.equal(nameTaken(initialWorkspace, "云帆科技"), true);
  assert.equal(nameTaken(initialWorkspace, "云帆科技", "yunfan"), false);
  const remaining = selectCompanyCustomer({
    ...initialWorkspace,
    customers: initialWorkspace.customers.filter((c) => c.id !== "yunfan"),
  });
  assert.equal(remaining.customerId, "senyuan");
  const empty = selectCompanyCustomer({
    ...remaining,
    customers: remaining.customers.filter((c) => c.sellerId !== "crm"),
  });
  assert.equal(empty.customerId, "");
  assert.equal(companyCustomers(migrateWorkspace(empty)).length, 0);
  assert.equal(
    selectCompanyCustomer({ ...empty, sellerId: "laser" }).customerId,
    "hongda",
  );
  assert.equal(
    migrateWorkspace({ ...empty, customers: [] }).customers.length,
    0,
  );
});
test("embedding model ID is forwarded by the shared settings helper and client request", async (t) => {
  const settings = { ...defaults, MODEL_EMBEDDING: "custom-embedding-v2" };
  assert.equal(hubSettings(settings).MODEL_EMBEDDING, settings.MODEL_EMBEDDING);
  const mock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      embeddings: [
        [1, 0],
        [1, 0],
      ],
    }),
  );
  await retrieve(
    "试切",
    [{ text: "试切记录", source: "测试" }],
    "test",
    settings,
    true,
  );
  const [url, init] = mock.mock.calls[0].arguments;
  assert.equal(url, "/api/embeddings");
  assert.equal(
    JSON.parse(String(init?.body)).settings.MODEL_EMBEDDING,
    settings.MODEL_EMBEDDING,
  );
});
