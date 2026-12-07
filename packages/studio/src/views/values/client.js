// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The All values page: every value the theme resolves to, in the header's mode, filtered first by kind, then by
// source. Each row shows the value's name, the value and one source badge, and a row the editor can change has Edit,
// which opens its control there; a change goes to /api/edit. The Theme page's palette and the inspector beside the
// Library edit through `edit` here, so studio has one way to write theme.toml.
import { $, make, region, status } from "/client/dom.js";

export const order = 15;
export const pages = () => [{ view: "values", place: "theme", label: "All values" }];

const ID = "values";
const HEX = /^#[0-9a-fA-F]{6}$/;
let state;
let route;
// The rows from /api/tokens, and which of their reads is current.
let facts;
let version = 0;
let fetched = -1;
let kind = "Colour";
let source = "";
// Reads the state again after a refused or unanswered edit, so the page shows theme.toml as studio has it.
let refresh;
// The row whose control is open, by its path; a row a link asked to open once the rows are read; and the last edit that
// did not save, { path, mode, value, outcome }, shown under its row while its mode shows, until the next edit.
let editing;
let asked;
let refused;

const root = () => region(ID, "main", { "aria-labelledby": "values-heading" });
const visible = () => route?.view === "values";

// A redraw replaces the page's controls, so it keeps the focused control, by id, with its caret.
export const keeping = (draw) => {
  const focused = document.activeElement?.id;
  const caret = typeof document.activeElement?.selectionStart === "number" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : undefined;
  draw();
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

// A role's control: a colour role picks a palette colour, a hex of its own or the value it starts from; a length or a
// number role takes a value, and an empty field gives it back.
const control = (role, current) => {
  const set = current.set.roles[role.path];
  const id = `role-${role.path.replaceAll(".", "-")}`;
  const resolved = current.roles[role.path];
  if (role.type === "color") {
    const custom = typeof set === "string" && HEX.test(set);
    const select = make("select", { id, "aria-label": role.path },
      make("option", { value: "", text: "As it starts", selected: set === undefined }),
      ...Object.keys(current.palette).map((name) => make("option", { value: name, text: name, selected: set === name })),
      make("option", { value: "#", text: "A hex of its own", selected: custom }));
    const [picker, text] = colourPair(`${id}-hex`, role.path, custom ? set : resolved, (hex) => send(role.path, hex));
    picker.hidden = text.hidden = !custom;
    select.addEventListener("change", () => {
      if (select.value === "#") { picker.hidden = text.hidden = false; return; }
      send(role.path, select.value || null);
    });
    return [select, picker, text];
  }
  const input = make("input", { id, "aria-label": role.path, type: role.type === "number" ? "number" : "text", step: "any", size: 8, value: set ?? "", placeholder: resolved ?? "" });
  input.addEventListener("change", () => send(role.path, input.value === "" ? null : role.type === "number" ? Number(input.value) : input.value));
  return [input];
};

// An edit from a row: an outcome other than saved shows by its control.
const send = async (key, value) => {
  const sent = route.mode;
  refused = undefined;
  const outcome = await edit(sent, "roles", key, value, "See its row.");
  refused = outcome && { path: key, mode: sent, value: `${key} = ${value ?? "the value it starts from"}`, outcome };
  keeping(show);
};

// The open row's control in `mode`, with the modes an edit reaches; none while the state lacks the mode, which the
// route then leaves.
const editor = (role, mode) => {
  const current = state.editor.modes.find((each) => each.name === mode);
  if (!current) return undefined;
  const scope = !state.editor.ownModes ? "An edit here holds in every mode."
    : current === state.editor.modes[0] ? `An edit here holds in ${mode}, and in each mode that does not set the role itself.` : `An edit here holds in ${mode} only.`;
  return make("div", { class: "edit" },
    make("p", { class: "scope", text: scope }),
    make("div", { class: "controls" }, ...control(role, current)));
};

// The last refused edit's reason, under the row it was for while its mode shows, whether or not the row is open.
const refusedUnder = (path, mode) => (refused?.path === path && refused.mode === mode ? make("div", { class: "edit" }, refusal(`${ID}-refusal`, refused.value, refused.outcome)) : undefined);

/** Opens the row of `role` once the page shows: its kind, every source, and its control with the focus. */
export const openRow = (role) => { asked = role; };

// A filter is a row of buttons that say which one is on.
const choices = (id, label, names, on, pick, count) => make("div", { id, class: "choices", role: "group", "aria-label": label },
  ...names.map(([value, text]) => make("button", { type: "button", "aria-pressed": String(value === on), "data-value": value, onclick: () => pick(value) },
    make("span", { text }), count && make("span", { class: "n", text: String(count(value)) }))));

const row = (mode) => (token) => {
  const role = state.editor.roles.find((each) => each.path === token.path);
  const open = role && editing === token.path;
  return make("li", { class: "token", "data-path": token.path },
    make("span", { class: "name" }, token.kind === "Colour" ? make("span", { class: "swatch", style: `background: ${token.value}`, "aria-hidden": "true" }) : undefined, make("b", { text: token.path })),
    make("code", { text: token.value }), make("span", { class: "badge", text: token.source.label }),
    role ? make("button", { type: "button", class: "button", id: `edit-${token.path.replaceAll(".", "-")}`, "aria-expanded": String(Boolean(open)), "aria-label": `Edit ${token.path}`, text: open ? "Close" : "Edit",
      onclick: () => { editing = open ? undefined : token.path; keeping(show); if (!open) $(`role-${token.path.replaceAll(".", "-")}`)?.focus(); } }) : make("span"),
    open ? editor(role, mode) : undefined, refusedUnder(token.path, mode));
};

const show = () => {
  const here = root();
  const heading = (...rest) => make("h2", { id: "values-heading" }, "All values", ...rest);
  if (!facts) { here.replaceChildren(heading(), make("p", { text: "Reading the theme." })); return; }
  if (facts.error) {
    // With no values to list, the row a link asked for still takes its edit, so a theme that does not build can be
    // repaired here.
    if (asked) { editing = asked; asked = undefined; }
    const role = editing && state.editor.roles.find((each) => each.path === editing);
    here.replaceChildren(heading(), make("p", { class: "build", role: "alert", text: facts.error }),
      role ? make("ul", { class: "token-list" }, make("li", { class: "token", "data-path": role.path },
        make("span", { class: "name" }, make("b", { text: role.path })), editor(role, route.mode), refusedUnder(role.path, route.mode))) : undefined);
    if (role && !here.contains(document.activeElement)) $(`role-${role.path.replaceAll(".", "-")}`)?.focus();
    return;
  }
  const mode = facts.modes.find((each) => each.name === route.mode) ?? facts.modes[0];
  const ofKind = (name) => mode.tokens.filter((token) => token.kind === name);
  // A link asked for a row: show its kind from every source, with its control open.
  const opening = asked && mode.tokens.find((token) => token.path === asked);
  if (opening) { kind = opening.kind; source = ""; editing = opening.path; }
  asked = undefined;
  const inKind = ofKind(kind);
  // The sources the kind holds, the theme first, then the rest in the order they appear.
  // A source is told by its id; two can share a label's words, so the label is only what the chip says.
  const sources = [...new Map(inKind.map((token) => [token.source.id, token.source])).values()].sort((a, b) => (b.id === "theme") - (a.id === "theme"));
  if (source && !sources.some((each) => each.id === source)) source = "";
  const shown = inKind.filter((token) => !source || token.source.id === source);
  // The focus returns to the same chip: its group and its value, since a kit can be named like a kind.
  const chip = document.activeElement?.closest?.(`#${ID} [data-value]`);
  const focused = chip && [chip.closest("[role=group]").id, chip.dataset.value];
  here.replaceChildren(
    heading(make("span", { class: "count", role: "status", text: `${shown.length} of ${mode.tokens.length}` })),
    ...(facts.stale ? [make("p", { class: "build", role: "status", text: "The theme does not build. Showing the last good build." })] : []),
    choices("token-kinds", "Kind", facts.kinds.map((name) => [name, name]), kind, (value) => { kind = value; source = ""; show(); }, (name) => ofKind(name).length),
    choices("token-sources", "Source", [["", "All"], ...sources.map((each) => [each.id, each.label])], source, (value) => { source = value; show(); }, (id) => inKind.filter((token) => !id || token.source.id === id).length),
    shown.length ? make("ul", { class: "token-list" }, ...shown.map(row(mode.name))) : make("p", { text: "No values match." }));
  if (focused) here.querySelector(`#${focused[0]} [data-value="${CSS.escape(focused[1])}"]`)?.focus();
  if (opening) {
    const field = $(`role-${opening.path.replaceAll(".", "-")}`);
    field?.focus();
    field?.scrollIntoView({ block: "center" });
  }
};

const load = async () => {
  if (!visible() || fetched === version) return;
  const sent = (fetched = version);
  try {
    const response = await fetch("/api/tokens");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    const answer = await response.json();
    if (sent !== version) return;
    facts = answer;
  } catch (error) {
    // An older request that fails leaves the newer rows as they are.
    if (sent !== version) return;
    console.error("studio: the values cannot be read", error);
    fetched = -1;
    facts = { error: "The values cannot be read from studio right now." };
  }
  keeping(show);
};

/** Takes the state; the rows are read again, since an edit or a build may have changed them. */
export const draw = (next, again) => {
  state = next;
  refresh = again;
  // A fresh read of the theme settles an edit whose outcome was unknown.
  if (refused?.outcome.kind === "unknown") refused = undefined;
  version++;
  if (route) keeping(show);
  load();
};

export const update = (next) => {
  const before = route;
  route = next;
  root().hidden = !visible();
  if (before?.mode !== route.mode) refused = undefined;
  if (!before || before.mode !== route.mode || before.view !== route.view) show();
  load();
};
