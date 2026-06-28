import { describe, expect, test } from "bun:test";
import { tapConfig, expandEnv } from "./config";

describe("tapConfig", () => {
  test("parses a JSON literal", () => {
    const cfg = tapConfig('{"relayURL":"http://localhost:9876","session":"app-ios"}');
    expect(cfg.relayURL).toBe("http://localhost:9876");
    expect(cfg.session).toBe("app-ios");
  });

  test("empty / missing → {} (no throw without env)", () => {
    expect(tapConfig(undefined)).toEqual({});
    expect(tapConfig("")).toEqual({});
  });

  test("falls back to REACT_UI_TAP_CONFIG (Node / Electron-main)", () => {
    process.env.REACT_UI_TAP_CONFIG = '{"session":"from-node"}';
    try {
      expect(tapConfig().session).toBe("from-node");
    } finally {
      delete process.env.REACT_UI_TAP_CONFIG;
    }
  });

  test("EXPO_PUBLIC_REACT_UI_TAP_CONFIG wins over REACT_UI_TAP_CONFIG", () => {
    process.env.EXPO_PUBLIC_REACT_UI_TAP_CONFIG = '{"session":"expo"}';
    process.env.REACT_UI_TAP_CONFIG = '{"session":"node"}';
    try {
      expect(tapConfig().session).toBe("expo");
    } finally {
      delete process.env.EXPO_PUBLIC_REACT_UI_TAP_CONFIG;
      delete process.env.REACT_UI_TAP_CONFIG;
    }
  });

  test("reads EXPO_PUBLIC_REACT_UI_TAP_CONFIG by default", () => {
    process.env.EXPO_PUBLIC_REACT_UI_TAP_CONFIG = '{"session":"from-env"}';
    try {
      expect(tapConfig().session).toBe("from-env");
    } finally {
      delete process.env.EXPO_PUBLIC_REACT_UI_TAP_CONFIG;
    }
  });

  test("expandEnv interpolates ${VAR} and ${VAR:-default}", () => {
    process.env.TAP_TEST_HOST = "10.0.2.2";
    try {
      expect(expandEnv("http://${TAP_TEST_HOST}:9876")).toBe("http://10.0.2.2:9876");
      expect(expandEnv("${TAP_TEST_MISSING:-localhost}")).toBe("localhost");
      expect(expandEnv("$$5")).toBe("$5");
    } finally {
      delete process.env.TAP_TEST_HOST;
    }
  });

  test("config strings interpolate before parse", () => {
    process.env.TAP_TEST_PORT = "9999";
    try {
      const cfg = tapConfig('{"relayURL":"http://localhost:${TAP_TEST_PORT}"}');
      expect(cfg.relayURL).toBe("http://localhost:9999");
    } finally {
      delete process.env.TAP_TEST_PORT;
    }
  });
});
