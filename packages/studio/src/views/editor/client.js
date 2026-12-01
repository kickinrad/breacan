// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Roles page: the chosen mode's roles, each sent to /api/edit as it changes. The Theme page's palette and the
// inspector beside the compare row edit through `edit` here, so studio has one way to write theme.toml.
import { $, make, region, status } from "/client/dom.js";

export const order = 15;
export const pages = () => [{ view: "roles", place: "theme", label: "Roles" }];

const HEX = /^#[0-9a-fA-F]{6}$/;
let state;
let mode;
// Reads the state again after a refused or unanswered edit, so the editor shows theme.toml as studio has it.
let refresh;
// The Roles page's last edit that did not save, { mode, value, outcome }, shown below the scope line while its mode
// shows, until the next edit or a change of mode.
let refused;
// An edit from the Roles page: an outcome other than saved shows on the page.
const send = async (table, key, value) => {
  const sent = mode;
  refused = undefined;
  const outcome = await edit(sent, table, key, value);
  refused = outcome && { mode: sent, value: `${key} = ${value ?? "the value it starts from"}`, outcome };
  keeping(drawEditor);
};

// A redraw replaces the editor's controls, so it keeps what the person was doing: the focused control (by id, with
// its caret) and which role groups are open.
export const keeping = (draw) => {
  const focused = document.activeElement?.id;
  const caret = typeof document.activeElement?.selectionStart === "number" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : undefined;
  const open = new Map([...document.querySelectorAll("#editor details[data-group]")].map((each) => [each.dataset.group, each.open]));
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
  status(`Saving ${key}…`);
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
      status(`Studio did not answer the edit of ${key} within ${EDIT_TIMEOUT / 1000} s, so whether it was saved is unknown. Studio shows theme.toml as it has it now.`, true);
      const shown = $("status").textContent;
      if (await refresh()) status(shown, true);
      return { kind: "unknown", reason: `Studio did not answer within ${EDIT_TIMEOUT / 1000} s.` };
    }
    // The request may not have reached studio, or reached it and lost its answer: either way the outcome is unknown.
    status(`Studio did not answer the edit of ${key} (${error.message}), so whether it was saved is unknown. Is breacan studio still running?`, true);
    return { kind: "unknown", reason: `Studio did not answer (${error.message}).` };
  } finally { clearTimeout(timer); }
  if (!response.ok) {
    const reason = body.error ?? `studio answered ${response.status}`;
    status(`Not saved: ${key}. ${where}`, true);
    // The caller records the refusal from this answer at once; the refresh after it, which may take a while, finds it there.
    const outcome = { kind: "refused", reason };
    record(outcome);
    await refresh();
    return outcome;
  }
  status(`Saved ${key} and rebuilt`);
};

export const list = (names) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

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

/** A colour picker beside a hex field, kept in step; either one's change sends the edit. */
export const colourPair = (id, label, value, send) => {
  const picker = make("input", { type: "color", id, value: HEX.test(value ?? "") ? value : undefined, "aria-label": `${label} colour` });
  const text = make("input", { type: "text", id: `${id}-text`, value: value ?? "", size: 8, spellcheck: "false", "aria-label": `${label} hex`, pattern: "#[0-9a-fA-F]{6}" });
  picker.addEventListener("change", () => { text.value = picker.value; send(picker.value); });
  text.addEventListener("change", () => { if (HEX.test(text.value)) { picker.value = text.value; send(text.value.toLowerCase()); } else status(`${label}: a colour is a hex like #rrggbb`, true); });
  return [picker, text];
};

// One role's control: a colour role picks a palette colour, a hex of its own or the value it starts from; a length or
// a number role takes a value, and an empty field gives it back.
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
      make("option", { value: "", text: "As it starts", selected: set === undefined }),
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
  return make("div", {},
    ...[...groups].map(([group, roles], at) => make("details", { "data-group": group, open: open.get(group) ?? at < 3 }, make("summary", { text: group }), ...roles.map((role) => roleRow(role, current)))));
};

const drawEditor = (open = new Map()) => {
  const current = state.editor.modes.find((each) => each.name === mode);
  const scope = state.editor.ownModes ? (current === state.editor.modes[0] ? `An edit here holds in ${mode}, and in each mode that does not set the role itself.` : `An edit here holds in ${mode} only.`)
    : "An edit here holds in every mode.";
  $("editor").replaceChildren(make("h2", { id: "roles-heading", text: "Roles" }), make("p", { class: "scope", text: scope }), ...(refused?.mode === mode ? [refusal("roles-refusal", refused.value, refused.outcome)] : []),
    rolesSection(current, open));
};

/** Draws the editor from the state, in the route's mode, keeping the focused control and the open role groups. */
export const draw = (next, again) => {
  state = next;
  refresh = again;
  // A fresh read of the theme settles an edit whose outcome was unknown.
  if (refused?.outcome.kind === "unknown") refused = undefined;
  region("editor", "main", { "aria-labelledby": "roles-heading" });
  // A mode the theme no longer has is redrawn by update, in the mode the route settles on.
  if (!state.editor.modes.some((each) => each.name === mode)) mode = undefined;
  if (mode) keeping(drawEditor);
};
export const update = (route) => {
  $("editor").hidden = route.view !== "roles";
  if (route.mode === mode) return;
  mode = route.mode;
  refused = undefined;
  keeping(drawEditor);
};
