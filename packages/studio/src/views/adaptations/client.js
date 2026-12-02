// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Adaptations pages: one for each design language the project's outputs draw the theme in, such as Apple or
// Material 3, at #view=adaptations&name=<language>. Each shows whether the theme stands on the language (Native), the
// outputs that use it, and its translation table: for each role the theme's value, the language's value, where the
// language's value comes from, and which one each output takes. The mode is the header's.
import { make, region } from "/client/dom.js";
import { href, moved } from "/client/route.js";

export const order = 5;
export const pages = (state) => (state.adaptations.length
  ? [{ view: "adaptations", place: "adaptations", noun: "adaptation", heading: "Adaptations", names: state.adaptations.map(({ name }) => name), titles: Object.fromEntries(state.adaptations.map(({ name, title }) => [name, title])) }]
  : [{ view: "adaptations", place: "adaptations", label: "Adaptations" }]);

const ID = "adaptations";
let state;
let route;
let facts;
let version = 0;
let fetched = -1;

const root = () => region(ID, "main", { "aria-labelledby": "adaptations-heading" });
const visible = () => route?.view === "adaptations";
const label = (name) => name[0].toUpperCase() + name.slice(1);

// A colour shows its swatch beside the value; any other kind, the value alone.
const value = (kind, text) => (text === undefined ? make("span", { class: "none", text: "None" })
  : make("span", { class: "value" }, kind === "color" ? make("span", { class: "swatch", style: `background: ${text}`, "aria-hidden": "true" }) : undefined, make("code", { text })));

const outputsList = (adaptation) => make("ul", { class: "users" }, ...adaptation.outputs.map((output) => make("li", {},
  make("a", { href: href(moved(route, { view: "outputs", name: undefined })), text: output.title }),
  ...output.looks.map((look) => make("span", { class: "look", text: look.error ? "Look cannot be read" : `Look: ${look.value}` })))));

// What an output takes for a role: the language's value when its Look takes that part from the language, else the theme's.
// An output with no Look keeps the theme's; one whose Look cannot be read says why.
const takes = (output, part, name) => {
  // The first Look that reads; when none does, the first one's reason.
  const look = output.looks.find((each) => !each.error) ?? output.looks[0];
  if (!look) return `${state.theme} (no Look)`;
  if (look.error) return look.error;
  return look.parts[part] ? `${name}'s` : state.theme;
};

const tableOf = (adaptation, mode) => {
  const users = adaptation.outputs;
  return adaptation.table.parts.map((group) => make("section", { class: "part", "aria-labelledby": `part-${group.part}` },
    make("h3", { id: `part-${group.part}`, text: label(group.part) }),
    make("table", {},
      make("thead", {}, make("tr", {}, make("th", { scope: "col", text: "Role" }), make("th", { scope: "col", text: "Theme" }), make("th", { scope: "col", text: `${adaptation.title} value` }),
        ...users.map((output) => make("th", { scope: "col", text: `${output.title} takes` })))),
      make("tbody", {}, ...group.rows.map((row) => {
        const shown = row.values[mode] ?? Object.values(row.values)[0] ?? {};
        return make("tr", { "data-role": row.path },
          make("th", { scope: "row", "data-label": "Role" }, make("code", { text: row.path })),
          make("td", { "data-label": "Theme" }, value(row.kind, shown.theme), shown.themeFrom && make("span", { class: "from", text: shown.themeFrom })),
          make("td", { "data-label": `${adaptation.title} value` }, value(row.kind, shown.language), make("span", { class: "from", text: row.source })),
          ...users.map((output) => make("td", { "data-label": `${output.title} takes`, class: "takes" }, takes(output, row.part, adaptation.title))));
      })))));
};

const show = () => {
  const here = root();
  const heading = (text, ...rest) => make("h2", { id: "adaptations-heading" }, text, ...rest);
  if (!facts) { here.replaceChildren(heading("Adaptations"), make("p", { text: "Reading the adaptations." })); return; }
  if (facts.error) { here.replaceChildren(heading("Adaptations"), make("p", { class: "problem", role: "alert", text: facts.error })); return; }
  if (!facts.adaptations.length) {
    here.replaceChildren(heading("Adaptations"), make("p", {}, "No output draws the theme in another design language yet. Add one, such as ", make("code", { text: "breacan add apple" }), "."));
    return;
  }
  const adaptation = facts.adaptations.find((each) => each.name === route.name) ?? facts.adaptations[0];
  const mode = facts.modes.includes(route.mode) ? route.mode : facts.modes[0];
  here.replaceChildren(
    heading(adaptation.title, adaptation.native ? make("span", { class: "native", text: "Native" }) : undefined),
    adaptation.outputs.length ? make("div", { class: "used" }, make("h3", { text: "Outputs" }), outputsList(adaptation)) : undefined,
    ...(adaptation.table.parts ? [...(adaptation.table.sourcesError ? [make("p", { class: "problem", role: "status", text: `The theme's sources cannot be read: ${adaptation.table.sourcesError}` })] : []), ...tableOf(adaptation, mode)] : [make("p", { class: "problem", role: "alert", text: adaptation.table.error })]));
};

const load = async () => {
  if (!visible() || fetched === version) return;
  const asked = (fetched = version);
  try {
    const response = await fetch("/api/adaptations");
    const answer = await response.json();
    if (asked !== version) return;
    if (!response.ok) throw new Error(answer.error);
    facts = answer;
  } catch (error) {
    if (asked !== version) return;
    console.error("studio: the adaptations cannot be read", error);
    fetched = -1;
    facts = { error: "The adaptations cannot be read from studio right now." };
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
