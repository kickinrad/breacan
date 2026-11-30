// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page: the theme's facts. It lists the check's problems, the base chain, the modes, each platform's chain,
// dial and coverage, every output with the files it wrote, the contrast exceptions, and every value the theme sets over
// its base. The shell's state holds the first three; /api/theme holds the rest.
import { make, region } from "/client/dom.js";

export const order = 10;
export const pages = () => [{ view: "theme", label: "Theme" }];

const KINDS = { opaque: "Values to review", scheme: "Scheme", receipt: "Files", build: "Build" };

let state;
// The state a page was drawn from, and the one the facts were fetched for, so a redraw fetches only when the theme changed.
let version = 0;
let fetched = -1;
let visible = false;
let facts;

const table = (head, rows, attributes = {}) => make("table", attributes,
  make("thead", {}, make("tr", {}, ...head.map((each) => make("th", { scope: "col", text: each })))),
  make("tbody", {}, ...rows.map((cells) => make("tr", {}, ...cells.map((cell) => make("td", {}, cell))))));
// A fact that could not be read says why. While theme.toml does not build, the Check section holds the reason, once.
const failure = (each) => make("p", { class: "build", text: state.problem ? "Not read while theme.toml does not build." : each.error });
const section = (id, title, ...children) => make("section", { id: `theme-${id}`, "aria-labelledby": `theme-${id}-heading` }, make("h3", { id: `theme-${id}-heading`, text: title }), ...children);
// A link to a place in studio: a role on the Palette page, or a part in the inspector.
const link = (target, text) => (target ? make("a", { href: `#${new URLSearchParams(target)}`, text }) : text);
const list = (names) => names.join(", ");

// The build's own message, less the wall of pairs that the groups below hold.
const lead = (message, grouped) => (grouped ? message.split("\n")[0].replace(/: the mode "[^"]*"( of the platform \S+)? does not hold:$/, ".") : message);

const contrastRows = (roles) => make("div", { "data-kind": "contrast" }, make("h4", { text: "Contrast" }),
  ...roles.map((each) => make("details", { class: "contrast", "data-role": each.role },
    make("summary", {}, link({ view: "palette", mode: state.modes[0]?.name ?? "" }, each.role), ` is below its floor on ${each.pairs.length || each.parts.length} ${(each.pairs.length || each.parts.length) === 1 ? "pair" : "pairs"}`),
    make("ul", { class: "pairs" },
      ...each.pairs.map((pair) => make("li", { text: `On ${pair.on}: ${pair.reads}:1, needs ${pair.floor}:1 (${list(pair.where)}).` })),
      ...each.parts.map((part) => make("li", {}, "Reaches ", link(part.link, part.token), ` on ${part.on}: ${part.reads}:1.`))))));

const checks = () => {
  const groups = facts?.check;
  // A build problem is the message the build failure above already holds.
  const problems = (groups ? groups.others : state.problems).filter((one) => !(state.problem && one.kind === "build"));
  const shown = [];
  if (state.problem) shown.push(make("pre", { class: "build", text: lead(state.problem, groups?.roles.length > 0) }));
  if (groups?.roles.length) shown.push(contrastRows(groups.roles));
  const kinds = { contrast: "Contrast", ...KINDS };
  for (const kind of Object.keys(kinds).filter((each) => problems.some((one) => one.kind === each))) {
    shown.push(make("div", { "data-kind": kind }, make("h4", { text: kinds[kind] }),
      make("ul", { class: "problems" }, ...problems.filter((one) => one.kind === kind).map((one) => make("li", { "data-kind": one.kind, text: one.message })))));
  }
  return shown.length ? make("div", {}, ...shown) : make("p", { text: "Check passes: every mode holds, and every file matches the receipt." });
};

const bases = () => section("bases", "Bases",
  make("p", { id: "theme-chain", text: state.bases.join(" ← ") }),
  facts.theme.error ? failure(facts.theme) : make("p", { text: facts.theme.kits.length ? `Kits: ${facts.theme.kits.join(", ")}` : "No kits." }));

const modes = () => section("modes", "Modes", table(["Mode", "Scheme", "Media"], state.modes.map((each, at) => [
  `${each.name}${at === 0 ? " (default)" : ""}`, each.scheme, each.media ?? "none"]), { id: "theme-mode-table" }));

const dialText = (dial) => (dial ? Object.entries(dial).map(([key, value]) => `${key}: ${value === "" ? "none" : value}`).join(", ") : "none");
const LEGEND = [
  ["Published", "the platform publishes the value."],
  ["Derived", "computed from values the platform publishes."],
  ["Judged", "chosen by us, because the platform has none."],
  ["Kept", "the platform has none, so the base below gives it."],
];
const platforms = () => section("platforms", "Platforms", facts.platforms.error ? failure(facts.platforms)
  : !facts.platforms.length ? make("p", { text: "The theme uses no platform." })
    : make("div", {},
      table(["Platform", "Published", "Derived", "Judged", "Kept", "Colour roles", "Dial", "Chain"], facts.platforms.map((each) => each.error
        ? [each.platform, make("span", { class: "build", text: each.error })]
        : [each.platform, String(each.published), String(each.derived), String(each.judged), String(each.kept), String(each.total), dialText(each.dial), each.chain.join(" ← ")]),
      { id: "theme-platform-table" }),
      make("dl", { class: "legend", id: "theme-legend" }, ...LEGEND.flatMap(([term, text]) => [make("dt", { text: term }), make("dd", { text })]))));

const outputs = () => {
  if (facts.outputs.error) return section("outputs", "Outputs", failure(facts.outputs));
  // An error that most outputs share, such as an out-of-date receipt, is said once above the list.
  const counts = new Map();
  for (const each of facts.outputs) if (each.error) counts.set(each.error, (counts.get(each.error) ?? 0) + 1);
  const shared = [...counts].filter(([, count]) => count > 1).map(([error]) => error);
  return section("outputs", "Outputs", ...shared.map((error) => make("p", { class: "build", text: error })),
    make("ul", { class: "outputs" }, ...facts.outputs.map((each) => make("li", { "data-output": each.name },
      make("strong", { text: each.name }), each.platform ? make("span", { text: ` (platform: ${each.platform})` }) : undefined,
      each.error && !shared.includes(each.error) ? make("p", { class: "build", text: each.error }) : undefined,
      each.files?.length ? make("ul", {}, ...each.files.map((file) => make("li", {}, make("a", { href: `/file/${file.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener", text: file })))) : each.files ? make("p", { text: "No files." }) : undefined))));
};

const exceptions = () => {
  if (facts.contrast.error) return section("contrast", "Contrast exceptions", failure(facts.contrast));
  const { exceptions: list, lowered } = facts.contrast;
  return section("contrast", "Contrast exceptions", list.length || lowered.length
    ? make("ul", { class: "exceptions" },
      ...list.map((each) => make("li", { text: `${each.name}: ${each.fg} on ${each.bg} may read ${each.min}:1, below its ${each.floor}:1 floor. It reads ${each.reads}:1 in ${each.mode}. ${each.why}` })),
      ...lowered.map((each) => make("li", { text: `${each.fg} on ${each.bg} may read ${each.min}:1, below the ${each.from}:1 of the kit ${each.kit}. ${each.why}` })))
    : make("p", { text: "The theme makes no exception." }));
};

const overrides = () => section("overrides", "Values the theme sets", ...facts.overrides.map(({ mode, values }) => make("div", { "data-mode": mode },
  make("h4", { text: mode }),
  values.length ? table(["Role", "Value", "Set in"], values.map((each) => [link(each.link, each.path), each.palette ? `${each.value} (${each.palette})` : each.value, `[${each.table}]`]), { class: "overrides" }) : make("p", { text: "The theme sets none." }))));

const show = () => {
  const root = region("theme", "main", { "aria-labelledby": "theme-heading" });
  root.replaceChildren(make("h2", { id: "theme-heading", text: "Theme" }), section("check", "Check", checks()), ...(facts ? [bases(), modes(), platforms(), outputs(), exceptions(), overrides()] : [make("p", { text: "Reading the theme." })]));
};

// The facts are read when the page is open and the theme has changed since.
const load = async () => {
  if (!visible || fetched === version) return;
  const asked = (fetched = version);
  try {
    const response = await fetch("/api/theme");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    const answer = await response.json();
    if (asked !== version) return;
    facts = answer;
  } catch (error) {
    fetched = -1;
    facts = undefined;
    region("theme", "main").replaceChildren(make("h2", { text: "Theme" }), make("p", { class: "build", text: `Cannot read the theme's facts (${error.message}).` }));
    return;
  }
  show();
};

export const draw = (next) => {
  state = next;
  version++;
  show();
  load();
};

export const update = (route) => {
  region("theme", "main").hidden = route.view !== "theme";
  visible = route.view === "theme";
  load();
};
