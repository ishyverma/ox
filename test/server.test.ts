import { expect, test } from "vitest";
import { isLocal } from "../src/server.js";

test("answers only requests addressed to this machine", () => {
  for (const host of ["localhost:4319", "127.0.0.1:4319", "[::1]:4319", "LOCALHOST"]) expect(isLocal(host)).toBe(true);
  // A page whose domain was pointed at 127.0.0.1 still says its own name here.
  for (const host of ["evil.example:4319", "localhost.evil.example", "127.0.0.1.evil.example:4319", "", undefined]) expect(isLocal(host)).toBe(false);
});
