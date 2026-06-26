import { describe, expect, test } from "bun:test";
import { RelayServer } from "./RelayServer";

describe("RelayServer", () => {
  test("a command queued while the app is busy is delivered on its next poll", async () => {
    const relay = new RelayServer();

    // App connects by parking a poll, then takes command A — now it's "busy".
    const firstPoll = relay.waitForNextRequest(null);
    const respA = relay.dispatchRequest({ type: "get", path: "a" }, null);
    const reqA = await firstPoll;
    expect(reqA.path).toBe("a");

    // App is no longer waiting, but stays connected — command B must queue.
    const respB = relay.dispatchRequest({ type: "get", path: "b" }, null);
    expect(respB).not.toBeNull();

    // App finishes A and polls again — it receives the queued B.
    relay.submitResponse(null, { _reqID: reqA._reqID, data: "A" });
    const reqB = await relay.waitForNextRequest(null);
    expect(reqB.path).toBe("b");
    expect(reqB._reqID).toBeDefined();

    relay.submitResponse(null, { _reqID: reqB._reqID, data: "B" });
    expect((await respA!).data).toBe("A");
    expect((await respB!).data).toBe("B");
  });

  test("waiting poll receives a request as soon as it arrives", async () => {
    const relay = new RelayServer();

    // App polls first and parks.
    const pollPromise = relay.waitForNextRequest(null);

    // Agent command should wake the parked poll.
    const responsePromise = relay.dispatchRequest({ type: "set", path: "x", value: 1 }, null);
    const delivered = await pollPromise;
    expect(delivered.type).toBe("set");

    relay.submitResponse(null, { _reqID: delivered._reqID, data: null });
    const response = await responsePromise!;
    expect(response.data).toBeNull();
  });

  test("no connected app yields null dispatch", () => {
    const relay = new RelayServer();
    // Default target, nobody has polled → cannot route.
    expect(relay.dispatchRequest({ type: "get", path: "." }, null)).toBeNull();
  });

  test("device routing keeps queues isolated", async () => {
    const relay = new RelayServer();

    const iosResponse = relay.dispatchRequest({ type: "get", path: "a" }, "ios");
    const androidResponse = relay.dispatchRequest({ type: "get", path: "b" }, "android");
    expect(iosResponse).not.toBeNull();
    expect(androidResponse).not.toBeNull();

    const iosReq = await relay.waitForNextRequest("ios");
    const androidReq = await relay.waitForNextRequest("android");
    expect(iosReq.path).toBe("a");
    expect(androidReq.path).toBe("b");

    relay.submitResponse("ios", { _reqID: iosReq._reqID, data: "A" });
    relay.submitResponse("android", { _reqID: androidReq._reqID, data: "B" });
    expect((await iosResponse!).data).toBe("A");
    expect((await androidResponse!).data).toBe("B");
  });

  test("health reports connected devices", async () => {
    const relay = new RelayServer();
    relay.waitForNextRequest("ios"); // park a poll → device is connected
    const health = relay.health();
    expect(health.status).toBe("ok");
    expect(health.appConnected).toBe(true);
    expect(health.devices.some((d) => d.device === "ios")).toBe(true);
  });
});
