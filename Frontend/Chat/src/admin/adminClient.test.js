import { test } from "node:test";
import assert from "node:assert/strict";
import { createAdminClient, adminConfiguration } from "./adminClient.js";
import { catalog } from "./copy.js";
const config = {
  local: false,
  api: "https://backend.invalid/api",
  key: "fixture",
  auth: "https://auth.invalid/sign-in",
  refresh: "https://auth.invalid/refresh",
};
const reply = (status, body) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(body),
});
const token = {
  idToken: "private-id",
  refreshToken: "private-refresh",
  expiresIn: "3600",
};
function harness(responses, clock) {
  const calls = [];
  return {
    calls,
    client: createAdminClient(
      config,
      async (...args) => {
        calls.push(args);
        const next = responses.shift();
        if (next instanceof Error) throw next;
        return typeof next === "function" ? next(...args) : next;
      },
      clock
    ),
  };
}
test("release never selects local exchange, and absent explicit production config fails closed", () => {
  assert.throws(
    () => adminConfiguration({ VITE_ADMIN_LOCAL_DEMO: "true" }, false),
    { code: "configuration" }
  );
  assert.equal(
    adminConfiguration({ VITE_ADMIN_LOCAL_DEMO: "true" }, true).local,
    true
  );
  assert.throws(() =>
    adminConfiguration(
      {
        VITE_ADMIN_FIREBASE_API_KEY: "key",
        VITE_ADMIN_BACKEND_URL: "http://bad.invalid",
      },
      false
    )
  );
});
test("Firebase sign-in alone cannot grant Admin access", async () => {
  const h = harness([reply(200, token), reply(403, {})]);
  await assert.rejects(h.client.login("a", "b"), { code: "access" });
  assert.equal(h.client.snapshot().signedIn, false);
});
test("capabilities are server supplied and secrets never appear in public snapshots", async () => {
  const h = harness([
    reply(200, token),
    reply(200, { canReview: true, canEnforce: false, privateField: "secret" }),
  ]);
  await h.client.login("a", "b");
  assert.deepEqual(h.client.snapshot(), {
    signedIn: true,
    canReview: true,
    canEnforce: false,
  });
  await assert.rejects(h.client.decide("ban", "case", { reason: "fake" }), {
    code: "access",
  });
  assert.equal(h.calls.length, 2);
  h.client.logout();
  assert.equal(h.client.snapshot().signedIn, false);
});
test("local mode exchanges only emulator ID tokens and still requires real Admin authorization", async () => {
  const calls = [];
  const responses = [
    reply(200, token),
    reply(200, { idToken: "test-host-signed" }),
    reply(200, { canReview: true, canEnforce: true }),
  ];
  const h = createAdminClient({ ...config, local: true }, async (...args) => {
    calls.push(args);
    return responses.shift();
  });
  await h.login("local", "fixture");
  assert.equal(calls[1][0], config.api + "/test-dev-identity/exchange");
  assert.equal(calls[2][1].headers.Authorization, "Bearer test-host-signed");
  h.logout();
});
test("mutations never retry after ambiguous failure; caller operation ID is preserved", async () => {
  const h = harness([
    reply(200, token),
    reply(200, { canReview: true, canEnforce: true }),
    new Error("network"),
  ]);
  await h.client.login("a", "b");
  const body = { operationId: "one-decision", reason: "Reviewed evidence" };
  await assert.rejects(h.client.decide("ban", "case", body), {
    code: "uncertain",
  });
  assert.equal(h.calls.length, 3);
  assert.deepEqual(JSON.parse(h.calls[2][1].body), body);
  h.client.logout();
});
test("logout fences a late privileged evidence result", async () => {
  let resolve;
  const delayed = new Promise((done) => {
    resolve = done;
  });
  const h = harness([
    reply(200, token),
    reply(200, { canReview: true }),
    () => delayed,
  ]);
  await h.client.login("a", "b");
  const pending = h.client.list("cases");
  h.client.logout();
  resolve(reply(200, { items: [{ id: "private" }], nextCursor: null }));
  await assert.rejects(pending, { code: "stale" });
});
test("renewal is single flight and happens before parallel reads, without restoring a logged-out session", async () => {
  let now = 0,
    renew;
  const deferred = new Promise((done) => {
    renew = done;
  });
  const h = harness(
    [
      reply(200, token),
      reply(200, { canReview: true }),
      () => deferred,
      reply(200, { items: [], nextCursor: null }),
      reply(200, { items: [], nextCursor: null }),
    ],
    () => now
  );
  await h.client.login("a", "b");
  now = 3590000;
  const a = h.client.list("cases"),
    b = h.client.list("reports");
  renew(
    reply(200, {
      id_token: "renewed",
      refresh_token: "rotated",
      expires_in: "3600",
    })
  );
  await Promise.all([a, b]);
  assert.equal(h.calls.filter(([url]) => url.includes("/refresh?")).length, 1);
  h.client.logout();
});
test("backend 403 immediately clears reviewer session and rejects stale privilege use", async () => {
  const h = harness([
    reply(200, token),
    reply(200, { canReview: true }),
    reply(403, {}),
  ]);
  await h.client.login("a", "b");
  await assert.rejects(h.client.list("audit"), { code: "access" });
  assert.equal(h.client.snapshot().signedIn, false);
});
test("paths cannot escape the Admin API and pagination is bounded", async () => {
  const h = harness([]);
  await assert.rejects(h.client.list("users"), { code: "invalid" });
  await assert.rejects(h.client.list("cases", { pageSize: 51 }), {
    code: "invalid",
  });
  await assert.rejects(h.client.evidence("reports", "../secret", "Review submitted evidence"), { code: "invalid" });
  assert.equal(h.calls.length, 0);
});
test("Vietnamese and English Admin catalogs have exact key parity", () =>
  assert.deepEqual(
    Object.keys(catalog.en).sort(),
    Object.keys(catalog.vi).sort()
  ));

 test("case access requires explicit purpose and uses only the audited scoped endpoint", async () => {
  const h = harness([reply(200, token), reply(200, {canReview:true}), reply(200,{data:{Content:"flagged"},items:[]})]);
  await h.client.login("a","b");
  await assert.rejects(h.client.evidence("cases","case-one",""), {code:"invalid"});
  await h.client.evidence("cases","case-one","Assess flagged content");
  assert.equal(h.calls[2][0],config.api+"/firebase-admin/moderation/cases/case-one/evidence-access");
  assert.equal(h.calls[2][1].method,"POST");
  assert.deepEqual(JSON.parse(h.calls[2][1].body),{purpose:"Assess flagged content",additionalContext:false});
  assert.equal(h.client.userCases,undefined); assert.equal(h.client.userSummary,undefined);
  h.client.logout();
 });
test("case media uses scoped audited POST and never publishes credentials in its result", async () => {
  const file=new Blob([new Uint8Array([1,2,3])],{type:"image/png"});
  const h=harness([reply(200,token),reply(200,{canReview:true,canEnforce:false}),{ok:true,status:200,blob:async()=>file}]);
  await h.client.login("a","b");await assert.rejects(h.client.mediaEvidence("case","message","short"),{code:"invalid"});
  const result=await h.client.mediaEvidence("case","message","Inspect the reported image");assert.equal(result,file);assert.match(h.calls[2][0],/reports\/case\/media\/message\/access$/);assert.equal(h.calls[2][1].method,"POST");assert.deepEqual(JSON.parse(h.calls[2][1].body),{purpose:"Inspect the reported image"});
});
test("late case-media bytes after logout are rejected", async () => {
  let resolve;const pending=new Promise(r=>{resolve=r;});const h=harness([reply(200,token),reply(200,{canReview:true,canEnforce:false}),()=>pending]);await h.client.login("a","b");const read=h.client.mediaEvidence("case","message","Inspect the reported image");await Promise.resolve();h.client.logout();resolve({ok:true,status:200,blob:async()=>new Blob(["x"],{type:"image/png"})});await assert.rejects(read,{code:"stale"});assert.equal(h.client.snapshot().signedIn,false);
});
