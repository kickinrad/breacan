// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// theme.toml's write-back, which studio and `breacan review` share: an edit changes the edited value's line and
// nothing else, a new key joins its own table in its spelling, and a removed key takes only its line. Ported from tests/toml-edit.test.ts.
import { expect, test } from "bun:test";
import { removeValue, setValue } from "../src/toml-edit.ts";

const theme = `# The acme theme.
name = "acme"

[modes]
default = "day"

[modes.night]
media = "(prefers-color-scheme: dark)" # dark rooms

[palette]
ink = "#101418" # the ground
blue = "#7aa2f7"

# Roles, as the neutral base names them.
[roles]
"color.surface.default" = "ink"
"corner.control" = "6px"
`;
const changed = (before: string, after: string) => after.split("\n").filter((line, i) => line !== before.split("\n")[i]);

test("an existing value changes on its own line, keeping its key, spacing and comment", () => {
  expect(changed(theme, setValue(theme, "palette.ink", "#000000"))).toEqual(['ink = "#000000" # the ground']);
  expect(changed(theme, setValue(theme, "roles.color.surface.default", "blue"))).toEqual(['"color.surface.default" = "blue"']);
  expect(changed(theme, setValue(theme, "modes.night.media", "(prefers-color-scheme: light)"))).toEqual(['media = "(prefers-color-scheme: light)" # dark rooms']);
});

test("a dotted key written bare is found and kept bare", () => {
  const bare = "[roles]\ncolor.surface.default = \"ink\"\ncolor.text.default = \"blue\" # body\n";
  expect(setValue(bare, "roles.color.text.default", "ink")).toBe("[roles]\ncolor.surface.default = \"ink\"\ncolor.text.default = \"ink\" # body\n");
  expect(setValue(bare, "roles.color.focus", "blue")).toBe("[roles]\ncolor.surface.default = \"ink\"\ncolor.text.default = \"blue\" # body\ncolor.focus = \"blue\"\n");
});

test("a new key joins its table after the table's last key, spelt as the table spells its keys", () => {
  expect(setValue(theme, "palette.red", "#ff0000")).toContain('blue = "#7aa2f7"\nred = "#ff0000"\n\n# Roles');
  expect(setValue(theme, "roles.color.focus", "blue")).toEndWith('"corner.control" = "6px"\n"color.focus" = "blue"\n');
});

test("a new table follows the tables beside it, before the next table's comment, or goes at the end", () => {
  expect(setValue(theme, "modes.night.palette.ink", "#000000")).toContain('media = "(prefers-color-scheme: dark)" # dark rooms\n\n[modes.night.palette]\nink = "#000000"\n\n[palette]');
  expect(setValue(theme, "modes.night.roles.color.text.default", "blue")).toContain('# dark rooms\n\n[modes.night.roles]\ncolor.text.default = "blue"\n\n[palette]');
  expect(setValue("name = \"acme\"\n", "palette.ink", "#000000")).toBe('name = "acme"\n\n[palette]\nink = "#000000"\n');
  const before = "[palette]\nink = \"#101418\"\n\n# Roles come next.\n[roles]\n";
  expect(setValue("[modes]\ndefault = \"day\"\n\n[modes.night]\nmedia = \"x\"\n\n# Palette.\n[palette]\n", "modes.night.palette.ink", "#000000"))
    .toBe("[modes]\ndefault = \"day\"\n\n[modes.night]\nmedia = \"x\"\n\n[modes.night.palette]\nink = \"#000000\"\n\n# Palette.\n[palette]\n");
  expect(Bun.TOML.parse(setValue(before, "palette.sea", "#0b5cad"))).toEqual({ palette: { ink: "#101418", sea: "#0b5cad" }, roles: {} });
});

test("a number is written bare, and so is a key with no dot", () => {
  expect(setValue(theme, "roles.density", 0.5)).toEndWith('"corner.control" = "6px"\ndensity = 0.5\n');
});

test("a removed key takes only its own line, and one theme.toml does not set fails", () => {
  expect(removeValue(theme, "palette.ink")).toBe(theme.replace('ink = "#101418" # the ground\n', ""));
  expect(() => removeValue(theme, "palette.red")).toThrow("theme.toml does not set palette.red on a line of its own");
});

test("a value written as a list or an inline table is not edited, and the failure says so", () => {
  expect(() => setValue("[palette]\nink = { value = \"#000000\" }\n", "palette.ink", "#ffffff")).toThrow("theme.toml: palette.ink is written as a list or inline table");
  expect(() => setValue("[approvals]\nink = [1]\n", "approvals.ink", "x", "brand.toml")).toThrow("brand.toml: approvals.ink is written as a list or inline table");
});

test("a CRLF file keeps CRLF on every line, the new ones included", () => {
  const crlf = theme.replaceAll("\n", "\r\n");
  const lf = (text: string) => text.replaceAll("\r\n", "\n");
  for (const [path, value] of [["palette.ink", "#000000"], ["palette.red", "#ff0000"], ["modes.night.palette.ink", "#000000"], ["roles.color.focus", "blue"]] as const) {
    const after = setValue(crlf, path, value);
    expect(after.split("\n").slice(0, -1).every((line) => line.endsWith("\r")), path).toBe(true);
    expect(lf(after)).toBe(setValue(theme, path, value));
  }
  expect(setValue("name = \"acme\"\r\n", "palette.ink", "#000000")).toBe('name = "acme"\r\n\r\n[palette]\r\nink = "#000000"\r\n');
  expect(removeValue(crlf, "palette.ink")).toBe(crlf.replace('ink = "#101418" # the ground\r\n', ""));
});

test("a key under [platform.<name>] goes to the file's [system.<name>] table when it keeps one, so no path is set in both", () => {
  const text = '[system.material.roles]\n"md.sys.color.surface-bright" = "#f1f1f1"\n';
  const set = setValue(text, "platform.material.roles.md.sys.color.surface-bright", "#eeeeee");
  expect(set).toBe('[system.material.roles]\n"md.sys.color.surface-bright" = "#eeeeee"\n');
  expect(removeValue(set, "platform.material.roles.md.sys.color.surface-bright")).toBe("[system.material.roles]\n");
  // A file with no [system.<name>] table keeps the older name.
  expect(setValue("", "platform.material.roles.md.sys.color.surface-bright", "#eeeeee")).toContain("[platform.material.roles]");
});
