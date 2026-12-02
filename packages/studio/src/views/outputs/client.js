// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Outputs page: the project's outputs as Apps, Tools and Agents. Each shows what it is for, the snippet to copy,
// its files and whether they are current, its Look and what it adds. Switching a part or a preset of a Look writes
// breacan.config.ts and rebuilds, through POST /api/look, so the Library's columns and the Adaptations page follow.
import { make, region, status } from "/client/dom.js";
import { href, moved } from "/client/route.js";

export const order = 6;
export const pages = () => [{ view: "outputs", place: "outputs", label: "Outputs" }];

const ID = "outputs";
const STATES = { current: "Current", stale: "Out of date", "not-built": "Not built" };
const SHOWN_FILES = 5;

let state;
let route;
let facts;
let version = 0;
let fetched = -1;
// The output and option a change is writing, so its controls wait, and the reason a change failed, by output and option.
let saving;
const failed = new Map();
// The control that had the focus when a change began: the controls wait while it writes, which drops the focus, so the
// page puts it back when it draws the result.
let keep;

const root = () => region(ID, "main", { "aria-labelledby": "outputs-heading" });
const visible = () => route?.view === "outputs";
const label = (name) => name[0].toUpperCase() + name.slice(1);

const copy = async (text, button) => {
  try {
    await navigator.clipboard.writeText(text);
    button.textContent = "Copied";
    setTimeout(() => { button.textContent = "Copy"; }, 1500);
  } catch {
    status("Studio could not copy it. Select the text and copy it.", true);
  }
};

const snippet = (output) => (output.snippet ? make("div", { class: "snippet" },
  make("pre", { tabindex: "0" }, make("code", { text: output.snippet })),
  make("button", { type: "button", class: "button", "aria-label": `Copy the ${output.title} snippet`, onclick: (event) => copy(output.snippet, event.currentTarget), text: "Copy" })) : output.snippetError ? make("p", { class: "problem", text: output.snippetError }) : undefined);

const files = (output) => {
  if (!output.files.length) return undefined;
  const item = (path) => make("li", {}, make("a", { href: `/file/${path.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener", text: path }));
  const [head, rest] = [output.files.slice(0, SHOWN_FILES), output.files.slice(SHOWN_FILES)];
  return make("div", {}, make("ul", { class: "files" }, ...head.map(item)),
    rest.length ? make("details", {}, make("summary", { text: `${rest.length} more ${rest.length === 1 ? "file" : "files"}` }), make("ul", { class: "files" }, ...rest.map(item))) : undefined);
};

const change = async (output, look, settings) => {
  const key = `${output.name}:${look.option}`;
  keep = document.activeElement?.closest?.(`#${ID} [data-key]`)?.dataset.key;
  saving = key;
  failed.delete(key);
  show();
  try {
    const response = await fetch("/api/look", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ output: output.name, option: look.option, settings }) });
    const answer = await response.json();
    if (!response.ok) throw new Error(answer.error);
  } catch (error) {
    failed.set(key, error.message);
  }
  saving = undefined;
  version++;
  await load();
};

const lookControls = (output, look) => {
  const key = `${output.name}:${look.option}`;
  const busy = saving !== undefined;
  const heading = make("h5", { text: `Look in ${look.name}` });
  if (look.error) return make("div", { class: "look" }, heading, make("p", { class: "problem", role: "alert", text: look.error }));
  const presets = make("div", { class: "choices", role: "group", "aria-label": `${output.title} ${look.name} presets` },
    ...look.presets.map((name) => make("button", { type: "button", "aria-pressed": String(look.preset === name), "data-key": `${key}:preset:${name}`, disabled: busy, onclick: () => change(output, look, [name]), text: name === "theme" ? state.theme : label(name) })));
  const parts = make("ul", { class: "parts" }, ...Object.entries(look.parts).map(([part, taken]) => make("li", {},
    make("label", {},
      make("input", { type: "checkbox", role: "switch", checked: taken, "data-key": `${key}:part:${part}`, disabled: busy, onchange: (event) => change(output, look, [`${part}=${event.currentTarget.checked ? look.language : "theme"}`]) }),
      make("span", { class: "part", text: label(part) }),
      make("span", { class: "to", text: taken ? look.name : state.theme })))));
  return make("div", { class: "look", "aria-busy": String(saving === key) }, make("div", { class: "look-head" }, heading, make("p", { class: "setting" }, make("code", { text: look.value }))), presets, parts,
    failed.has(key) ? make("pre", { class: "problem", role: "alert", text: failed.get(key) }) : undefined);
};

const adds = ({ adds: found }) => {
  const items = [...(found.preview ? ["Preview in the Library"] : []), ...found.panels.map((title) => `Panel: ${title}`), ...found.checks.map((name) => `Check: ${name}`), ...found.actions.map((summary) => `Action: ${summary}`)];
  return items.length ? make("ul", { class: "adds" }, ...items.map((text) => make("li", { text }))) : undefined;
};

const row = (term, body) => body && make("div", { class: "row" }, make("dt", { text: term }), make("dd", {}, body));

const card = (output) => make("article", { class: "output", "data-output": output.name, "aria-labelledby": `output-${output.name}` },
  make("header", {}, make("h4", { id: `output-${output.name}`, text: output.title }), make("span", { class: "state", "data-state": output.state, text: STATES[output.state] })),
  make("dl", {},
    row("For", output.summary && make("span", { text: output.summary })),
    row("Use", snippet(output)),
    row("Files", files(output)),
    row("Look", output.looks.length ? make("div", { class: "looks" }, ...output.looks.map((look) => lookControls(output, look))) : undefined),
    row("Adaptation", output.adaptations.length ? make("ul", { class: "languages" }, ...output.adaptations.map((each) => make("li", {}, make("a", { href: href(moved(route, { view: "adaptations", name: each.name })), text: each.title })))) : undefined),
    row("Adds", adds(output))));

const show = () => {
  const here = root();
  const heading = make("h2", { id: "outputs-heading", text: "Outputs" });
  if (!facts) { here.replaceChildren(heading, make("p", { text: "Reading the outputs." })); return; }
  if (facts.error) { here.replaceChildren(heading, make("p", { class: "problem", role: "alert", text: facts.error })); return; }
  // The focus returns to the same control after the page draws again.
  const focused = document.activeElement?.closest?.(`#${ID} [data-key]`)?.dataset.key ?? keep;
  here.replaceChildren(heading, ...(facts.groups.length
    ? facts.groups.map((group) => make("section", { class: "group", "aria-labelledby": `group-${group.key}` },
      make("h3", { id: `group-${group.key}` }, group.title, make("span", { class: "count", text: String(group.outputs.length) })),
      make("div", { class: "cards" }, ...group.outputs.map(card))))
    : [make("p", {}, "This project has no outputs yet. Add one with ", make("code", { text: "breacan add" }), ".")]));
  if (focused) here.querySelector(`[data-key="${CSS.escape(focused)}"]`)?.focus();
  if (saving === undefined) keep = undefined;
};

const load = async () => {
  if (!visible() || fetched === version) return;
  const asked = (fetched = version);
  try {
    const response = await fetch("/api/outputs");
    const answer = await response.json();
    if (asked !== version) return;
    if (!response.ok) throw new Error(answer.error);
    facts = answer;
  } catch (error) {
    if (asked !== version) return;
    console.error("studio: the outputs cannot be read", error);
    fetched = -1;
    facts = { error: "The outputs cannot be read from studio right now." };
  }
  show();
};

export const draw = (next) => {
  state = next;
  version++;
  if (route) show();
  load();
};

export const update = (next) => {
  route = next;
  root().hidden = !visible();
  if (visible()) { show(); load(); }
};

export const reload = () => { version++; load(); };
