import { describe, expect, test } from "bun:test";
import { RelayServer } from "./RelayServer";

function promiseOf(r: ReturnType<RelayServer["dispatchRequest"]>): Promise<Record<string, unknown>> {
  if ("error" in r) throw new Error(`expected a route, got error: ${r.error}`);
  return r.promise;
}

describe("RelayServer routing", () => {
  test("single connected session auto-routes (no -s needed)", async () => {
    const relay = new RelayServer();
    relay.registerSession("ios", { bundle: "com.x" });

    const r = relay.dispatchRequest({ type: "get", path: "a" }, null);
    const req = await relay.waitForNextRequest("ios");
    expect(req.path).toBe("a");

    relay.submitResponse("ios", { _reqID: req._reqID, data: 1 });
    expect((await promiseOf(r)).data).toBe(1);
  });

  test("no app connected → 503", () => {
    const relay = new RelayServer();
    const r = relay.dispatchRequest({ type: "get", path: "." }, null);
    expect(r).toEqual({ error: "no app connected", status: 503 });
  });

  test("two apps, no target → 409 with the candidate list (no silent first-pick)", () => {
    const relay = new RelayServer();
    relay.registerSession("projA-ios", {});
    relay.registerSession("projB-android", {});

    const r = relay.dispatchRequest({ type: "get", path: "a" }, null);
    if (!("error" in r)) throw new Error("expected an error");
    expect(r.status).toBe(409);
    expect(r.error).toContain("projA-ios");
    expect(r.error).toContain("projB-android");
  });

  test("explicit -s resolves by unique substring", async () => {
    const relay = new RelayServer();
    relay.registerSession("projA-ios", {});
    relay.registerSession("projB-android", {});

    const r = relay.dispatchRequest({ type: "get", path: "a" }, "ios"); // → projA-ios
    const req = await relay.waitForNextRequest("projA-ios");
    expect(req.path).toBe("a");
    relay.submitResponse("projA-ios", { _reqID: req._reqID, data: "A" });
    expect((await promiseOf(r)).data).toBe("A");
  });

  test("ambiguous substring → 409", () => {
    const relay = new RelayServer();
    relay.registerSession("projA-ios", {});
    relay.registerSession("projB-ios", {});

    const r = relay.dispatchRequest({ type: "get", path: "a" }, "ios");
    if (!("error" in r)) throw new Error("expected an error");
    expect(r.status).toBe(409);
    expect(r.error).toContain("projA-ios");
    expect(r.error).toContain("projB-ios");
  });

  test("unknown -s → 404 with a hint", () => {
    const relay = new RelayServer();
    relay.registerSession("ios", {});
    const r = relay.dispatchRequest({ type: "get", path: "a" }, "nope");
    if (!("error" in r)) throw new Error("expected an error");
    expect(r.status).toBe(404);
    expect(r.error).toContain("no such session: nope");
  });
});

describe("RelayServer pairing", () => {
  test("a command queued while the app is busy is delivered on its next poll", async () => {
    const relay = new RelayServer();

    const firstPoll = relay.waitForNextRequest("ios"); // connect + park
    const respA = relay.dispatchRequest({ type: "get", path: "a" }, "ios");
    const reqA = await firstPoll;
    expect(reqA.path).toBe("a");

    const respB = relay.dispatchRequest({ type: "get", path: "b" }, "ios"); // queues while busy
    if ("error" in respB) throw new Error(respB.error);

    relay.submitResponse("ios", { _reqID: reqA._reqID, data: "A" });
    const reqB = await relay.waitForNextRequest("ios");
    expect(reqB.path).toBe("b");

    relay.submitResponse("ios", { _reqID: reqB._reqID, data: "B" });
    expect((await promiseOf(respA)).data).toBe("A");
    expect((await promiseOf(respB)).data).toBe("B");
  });

  test("a parked poll receives a request as soon as it arrives", async () => {
    const relay = new RelayServer();
    const pollPromise = relay.waitForNextRequest("ios");
    const resp = relay.dispatchRequest({ type: "set", path: "x", value: 1 }, "ios");
    const delivered = await pollPromise;
    expect(delivered.type).toBe("set");
    relay.submitResponse("ios", { _reqID: delivered._reqID, data: null });
    expect((await promiseOf(resp)).data).toBeNull();
  });
});

describe("RelayServer sessions", () => {
  test("registerSession records metadata and shows up in list/health", () => {
    const relay = new RelayServer();
    relay.registerSession("ios", { commit: "abc1", project: "projA" });

    const list = relay.list();
    expect(list).toHaveLength(1);
    expect(list[0].session).toBe("ios");
    expect(list[0].meta).toEqual({ commit: "abc1", project: "projA" });
    expect(list[0].connected).toBe(true);

    expect(relay.health().appConnected).toBe(true);
  });

  test("re-register merges metadata (survives reconnect)", () => {
    const relay = new RelayServer();
    relay.registerSession("ios", { commit: "abc1" });
    relay.registerSession("ios", { branch: "feature-x" });
    expect(relay.list()[0].meta).toEqual({ commit: "abc1", branch: "feature-x" });
  });
});
