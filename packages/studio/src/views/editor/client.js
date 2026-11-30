// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Palette page: the chosen mode's palette colours, grouped by what they colour and each with the roles that use
// it, then the roles, each sent to /api/edit as it changes. The inspector beside the compare row edits a part's roles
// through `edit` here, so studio has one way to write theme.toml.
import { $, make, region, status } from "/client/dom.js";

export const order = 15;
export const pages = () => [{ view: "palette", label: "Palette" }];

const HEX = /^#[0-9a-fA-F]{6}$/;
let state;
let mode;
// Reads the state again after a refused or unanswered edit, so the editor shows theme.toml as studio has it.
let refresh;
// The Palette page's last edit that did not save, { mode, value, outcome }, shown below the scope line while its mode
// shows, until the next edit or a change of mode.
let refused;
// An edit from the Palette page: an outcome other than saved shows on the page.
const send = async (table, key, value) => {
  const sent = mode;
  refused = undefined;
  const outcome = await edit(sent, table, key, value);
  refused = outcome && { mode: sent, value: `${table}.${key} = ${value ?? "the base's"}`, outcome };
  keeping(drawEditor);
};

// A redraw replaces the editor's controls, so it keeps what the person was doing: the focused control (by id, with
// its caret) and which role groups are open.
export const keeping = (draw) => {
  const focused = document.activeElement?.id;
  const caret = typeof document.activeElement?.selectionStart === "number" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : undefined;
  const open = new Map([...document.querySelectorAll("#editor details")].map((each) => [each.dataset.group, each.open]));
  draw(open);
  const again = focused && document.getElementById(focused);
  if (!again) return;
  again.focus();
  if (caret && typeof again.selectionStart === "number") again.setSelectionRange(...caret);
};

// How long an edit waits for its answer: well past a normal build, which takes a second or two.
const EDIT_TIMEOUT = 30_000;

// Every edit ends in a status: saved, refused, or unknown (no answer in time, or none at all), so "Saving" never stays.
// It returns nothing when the edit was saved, else its outcome, { kind: "refused" | "unknown", reason }. A refusal also goes
// to `record` as soon as the answer is in, before the page is read again; an unknown outcome is settled by that read. The reason
// shows by its field or on its page (`refusal`), so the status line names only the edit and `where` the reason is.
export const edit = async (mode, table, key, value, where = "See the note at the top.", record = () => {}) => {
  status(`Saving ${table}.${key}…`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EDIT_TIMEOUT);
  let response;
  let body;
  try {
    response = await fetch("/api/edit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode, table, key, value }), signal: controller.signal });
    body = await response.json();
  } catch (error) {
    if (controller.signal.aborted) {
      // The server may still save it: say so, and show the theme as it is now.
      status(`Studio did not answer ${table}.${key} within ${EDIT_TIMEOUT / 1000} s, so whether it was saved is unknown. The editor shows theme.toml as studio has it now.`, true);
      const shown = $("status").textContent;
      if (await refresh()) status(shown, true);
      return { kind: "unknown", reason: `Studio did not answer within ${EDIT_TIMEOUT / 1000} s.` };
    }
    // The request may not have reached studio, or reached it and lost its answer: either way the outcome is unknown.
    status(`Studio did not answer ${table}.${key} (${error.message}), so whether it was saved is unknown. Is breacan studio still running?`, true);
    return { kind: "unknown", reason: `Studio did not answer (${error.message}).` };
  } finally { clearTimeout(timer); }
  if (!response.ok) {
    const reason = body.error ?? `studio answered ${response.status}`;
    status(`Not saved: ${table}.${key}. ${where}`, true);
    // The caller records the refusal from this answer at once; the refresh after it, which may take a while, finds it there.
    const outcome = { kind: "refused", reason };
    record(outcome);
    await refresh();
    return outcome;
  }
  status(`Saved ${body.saved} and rebuilt`);
};

const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The modes an edit of `table`'s `key` in the mode `modeName` reaches: a mode's own table only that mode; the theme's
 * plain table the default mode and each mode whose own table does not set the key; with no [modes], every mode.
 */
export const reachOf = (table, key, modeName) => {
  const { modes, ownModes } = state.editor;
  if (!ownModes) return modes.map((each) => each.name);
  if (modeName !== modes[0].name) return [modeName];
  return modes.filter((each, at) => at === 0 || each.set[table][key] === undefined).map((each) => each.name);
};
export const reachText = (names) => `${list(names)} ${names.length === 1 ? "reads" : "read"}`;

/**
 * An edit's outcome when it did not save, once, by its field. A refusal says what was refused, then the problem
 * `first` picks from the build's lines (the first when it picks none), and the rest behind "and N more". An unknown
 * outcome says so and offers to read the theme again.
 */
export const refusal = (id, value, { kind, reason }, first = () => false) => {
  if (kind === "unknown") {
    return make("div", { class: "refusal unknown", role: "alert", id },
      make("p", {}, make("strong", { text: `Unknown whether ${value} was saved. ` }), reason),
      make("button", { type: "button", id: `${id}-reload`, text: "Reload the theme", onclick: () => refresh() }));
  }
  const [head, ...lines] = reason.split("\n").filter(Boolean);
  const problems = lines.length ? lines : [];
  const main = problems.find(first) ?? problems[0];
  const rest = problems.filter((each) => each !== main);
  const cap = (text) => text.charAt(0).toUpperCase() + text.slice(1);
  const kept = head.match(/^not saved, (\S+) is as it was: ?(.*)$/);
  const told = kept ? `${kept[1]} is as it was. ${cap(kept[2])}` : cap(head.replace(/^not saved: /, ""));
  return make("div", { class: "refusal", role: "alert", id },
    make("p", {}, make("strong", { text: `Not saved: ${value}. ` }), told),
    main && make("p", { class: "problem", text: main }),
    rest.length && make("details", {}, make("summary", { text: `and ${rest.length} more` }), make("ul", {}, ...rest.map((each) => make("li", { text: each })))));
};

// A colour picker beside a hex field, kept in step; either one's change sends the edit.
const colourPair = (id, label, value, send) => {
  const picker = make("input", { type: "color", id, value: HEX.test(value ?? "") ? value : undefined, "aria-label": `${label} colour` });
  const text = make("input", { type: "text", id: `${id}-text`, value: value ?? "", size: 8, spellcheck: "false", "aria-label": `${label} hex`, pattern: "#[0-9a-fA-F]{6}" });
  picker.addEventListener("change", () => { text.value = picker.value; send(picker.value); });
  text.addEventListener("change", () => { if (HEX.test(text.value)) { picker.value = text.value; send(text.value.toLowerCase()); } else status(`${label}: a colour is a hex like #rrggbb`, true); });
  return [picker, text];
};

// The palette's groups, by what a colour's roles colour: a colour some accent role uses is an accent, whatever else
// uses it. Judgment: accents and status colours read first, since a designer looks for the brand colours.
const GROUPS = [["accents", "Accents"], ["status", "Status colours"], ["neutrals", "Neutrals"], ["on", "On colours"], ["unused", "Not used by a role"]];
const familyOf = (role) => {
  const head = role.split(".")[1];
  if (head.startsWith("on-")) return "on";
  if (head === "accent" || head.startsWith("accent-")) return "accents";
  return head === "status" ? "status" : "neutrals";
};
const groupFor = (uses = []) => GROUPS.map(([key]) => key).find((key) => uses.some((role) => familyOf(role) === key)) ?? "unused";

// A colour's uses in each mode, and the modes an edit of it here reaches.
// One block per mode, so a long list of roles stays its own line.
const usesList = (name) => state.editor.modes.flatMap((each, i) => [...(i ? [" "] : []), make("span", { text: `${each.name}: ${each.uses[name]?.join(", ") ?? "no role"}.` })]);
const paletteSection = (current) => {
  const row = (name, value) => make("div", { class: "row", "data-palette": name },
    make("label", { for: `palette-${name}`, text: name }), ...colourPair(`palette-${name}`, name, value, (hex) => send("palette", name, hex)),
    make("p", { class: "uses" }, "Used in ", ...usesList(name)),
    make("p", { class: "reach", text: `An edit here writes [${current === state.editor.modes[0] || !state.editor.ownModes ? "palette" : `modes.${mode}.palette`}], which ${reachText(reachOf("palette", name, mode))}.` }));
  // A colour's group is by its uses in every mode, so a colour only one mode uses keeps one place.
  const all = (name) => state.editor.modes.flatMap((each) => each.uses[name] ?? []);
  const groups = GROUPS.map(([key, heading]) => [key, heading, Object.entries(current.palette).filter(([name]) => groupFor(all(name)) === key)])
    .filter(([, , rows]) => rows.length)
    .map(([key, heading, rows]) => make("section", { class: "group", "data-group": key, "aria-labelledby": `palette-${key}` },
      make("h3", { id: `palette-${key}`, text: heading }), ...rows.map(([name, value]) => row(name, value))));
  const name = make("input", { type: "text", id: "palette-new-name", placeholder: "name", "aria-label": "New colour's name", size: 10 });
  const [picker, text] = colourPair("palette-new", "New colour", undefined, () => {});
  const add = make("form", { class: "row add", onsubmit: (event) => {
    event.preventDefault();
    const hex = HEX.test(text.value) ? text.value : picker.value;
    if (!name.value) return status("A new colour needs a name", true);
    send("palette", name.value, hex.toLowerCase());
  } }, name, picker, text, make("button", { type: "submit", text: "Add" }));
  return make("section", { "aria-labelledby": "palette-heading" }, make("h2", { id: "palette-heading", text: "Palette" }), ...groups, add);
};

// One role's control: a colour role picks a palette colour, a hex of its own or the base's value; a length or a
// number role takes a value, and an empty field gives it back to the base.
const groupOf = (path) => (path.startsWith("color.") ? path.split(".").slice(0, 2).join(".") : path.split(".")[0]);
const roleRow = (role, current) => {
  const set = current.set.roles[role.path];
  const id = `role-${role.path.replaceAll(".", "-")}`;
  const resolved = current.roles[role.path];
  // The row names the role within its group; the control's own name is the whole path.
  const short = role.path.slice(groupOf(role.path).length + 1) || role.path;
  const label = make("label", { for: id, title: `${role.path}: ${role.job}` }, make("code", { text: short }));
  if (role.type === "color") {
    const swatch = make("span", { class: "swatch", style: `background: ${resolved}`, title: resolved, "aria-hidden": "true" });
    const custom = typeof set === "string" && HEX.test(set);
    const select = make("select", { id, "aria-label": role.path },
      make("option", { value: "", text: "From the base", selected: set === undefined }),
      ...Object.keys(current.palette).map((name) => make("option", { value: name, text: name, selected: set === name })),
      make("option", { value: "#", text: "A hex of its own", selected: custom }));
    const [picker, text] = colourPair(`${id}-hex`, role.path, custom ? set : resolved, (hex) => send("roles", role.path, hex));
    picker.hidden = text.hidden = !custom;
    select.addEventListener("change", () => {
      if (select.value === "#") { picker.hidden = text.hidden = false; return; }
      send("roles", role.path, select.value || null);
    });
    return make("div", { class: "row", "data-role": role.path }, swatch, label, select, picker, text);
  }
  const input = make("input", { id, "aria-label": role.path, type: role.type === "number" ? "number" : "text", step: "any", size: 8, value: set ?? "", placeholder: resolved ?? "" });
  input.addEventListener("change", () => send("roles", role.path, input.value === "" ? null : role.type === "number" ? Number(input.value) : input.value));
  return make("div", { class: "row", "data-role": role.path }, make("span", { class: "swatch swatch--none", "aria-hidden": "true" }), label, input);
};

const rolesSection = (current, open) => {
  const groups = new Map();
  for (const role of state.editor.roles) {
    const group = groupOf(role.path);
    (groups.get(group) ?? groups.set(group, []).get(group)).push(role);
  }
  return make("section", { "aria-labelledby": "roles-heading" }, make("h2", { id: "roles-heading", text: "Roles" }),
    ...[...groups].map(([group, roles], at) => make("details", { "data-group": group, open: open.get(group) ?? at < 3 }, make("summary", { text: group }), ...roles.map((role) => roleRow(role, current)))));
};

const drawEditor = (open = new Map()) => {
  const current = state.editor.modes.find((each) => each.name === mode);
  const scope = state.editor.ownModes ? (current === state.editor.modes[0] ? "Edits go to the theme's own tables, which every mode starts from." : `Edits go to [modes.${mode}], which only this mode reads.`)
    : "theme.toml has no [modes], so an edit holds in every mode.";
  $("editor").replaceChildren(make("p", { class: "scope", text: scope }), ...(refused?.mode === mode ? [refusal("palette-refusal", refused.value, refused.outcome)] : []),
    paletteSection(current), rolesSection(current, open));
};

/** Draws the editor from the state, in the route's mode, keeping the focused control and the open role groups. */
export const draw = (next, again) => {
  state = next;
  refresh = again;
  // A fresh read of the theme settles an edit whose outcome was unknown.
  if (refused?.outcome.kind === "unknown") refused = undefined;
  region("editor", "main", { "aria-label": "Palette" });
  // A mode the theme no longer has is redrawn by update, in the mode the route settles on.
  if (!state.editor.modes.some((each) => each.name === mode)) mode = undefined;
  if (mode) keeping(drawEditor);
};
export const update = (route) => {
  $("editor").hidden = route.view !== "palette";
  if (route.mode === mode) return;
  mode = route.mode;
  refused = undefined;
  keeping(drawEditor);
};
