// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The local registry script publishes to this machine only: any other destination is refused, so a registry or scope
// set in a user's own config can never receive a package.
import { expect, test } from "bun:test";
import { assertLocal, destinationOf } from "../../../scripts/local-registry.mjs";

test("a destination other than localhost or 127.0.0.1 is refused", () => {
  for (const destination of ["https://registry.npmjs.org/", "http://127.0.0.1.evil.example/", "http://localhost.example.com/", "http://10.0.0.5:4873/", undefined, "not a url"]) {
    expect(() => assertLocal(destination)).toThrow("refusing to publish to");
  }
  for (const destination of ["http://127.0.0.1:4873/", "http://localhost:4873/"]) expect(() => assertLocal(destination)).not.toThrow();
});

test("the destination is read from what bun publish --dry-run prints", () => {
  expect(destinationOf("Tag: latest\nAccess: public\nRegistry: https://registry.npmjs.org/\n")).toBe("https://registry.npmjs.org/");
  expect(destinationOf("nothing here")).toBeUndefined();
  expect(() => assertLocal(destinationOf("Registry: https://registry.npmjs.org/\n"))).toThrow("https://registry.npmjs.org/");
});
