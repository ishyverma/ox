import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { loadEnv } from "../src/env.js";

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

test("reads .env, lets the real environment win, and doesn't mind a missing file", () => {
  const file = join(mkdtempSync(join(tmpdir(), "ox-env-")), ".env");
  expect(loadEnv(file)).toBe(false);
  writeFileSync(file, "OX_TEST_A=from-file\nOX_TEST_B=from-file\n");
  process.env.OX_TEST_B = "from-shell";
  expect(loadEnv(file)).toBe(true);
  expect(process.env.OX_TEST_A).toBe("from-file");
  expect(process.env.OX_TEST_B).toBe("from-shell");
});
