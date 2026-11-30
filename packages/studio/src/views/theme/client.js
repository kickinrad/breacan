// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page: the theme's facts. It lists the check's problems, the base chain, the modes, each platform's chain,
// dial and coverage, every output with the files it wrote, the contrast exceptions, and every value the theme sets over
// its base. The shell's state holds the first three; /api/theme holds the rest.
import { make, region } from "/client/dom.js";

export const order = 10;
export const pages = () => [{ view: "theme", label: "Theme" }];

const KINDS = { contrast: "Contrast", opaque: "Values to review", scheme: "Scheme", receipt: "Files", build: "Build" };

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

const checks = () => {
  if (state.problem) return make("pre", { class: "build", text: state.problem });
  if (!state.problems.length) return make("p", { text: "Check passes: every mode holds, and every file matches the receipt." });
  return make("div", {}, ...Object.keys(KINDS).filter((kind) => state.problems.some((each) => each.kind === kind)).map((kind) =>
    make("div", { "data-kind": kind }, make("h4", { text: KINDS[kind] }),
      make("ul", { class: "problems" }, ...state.problems.filter((each) => each.kind === kind).map((each) => make("li", { "data-kind": each.kind, text: each.message }))))));
};

const bases = () => section("bases", "Bases",
  make("p", { id: "theme-chain", text: state.bases.join(" ← ") }),
  facts.theme.error ? failure(facts.theme) : make("p", { text: facts.theme.kits.length ? `Kits: ${facts.theme.kits.join(", ")}` : "No kits." }));

const modes = () => section("modes", "Modes", table(["Mode", "Scheme", "Media"], state.modes.map((each, at) => [
  `${each.name}${at === 0 ? " (default)" : ""}`, each.scheme, each.media ?? "none"]), { id: "theme-mode-table" }));

const dialText = (dial) => (dial ? Object.entries(dial).map(([key, value]) => `${key}: ${value === "" ? "none" : value}`).join(", ") : "none");
const platforms = () => section("platforms", "Platforms", facts.platforms.error ? failure(facts.platforms)
  : !facts.platforms.length ? make("p", { text: "The theme uses no platform." })
    : table(["Platform", "Dial", "Chain", "Published", "Derived", "Judged", "Kept", "Colour roles"], facts.platforms.map((each) => each.error
      ? [each.platform, dialText(each.dial), each.chain.join(" ← "), make("span", { class: "build", text: each.error })]
      : [each.platform, dialText(each.dial), each.chain.join(" ← "), String(each.published), String(each.derived), String(each.judged), String(each.kept), String(each.total)]),
    { id: "theme-platform-table" }));

const outputs = () => section("outputs", "Outputs", facts.outputs.error ? failure(facts.outputs)
  : make("ul", { class: "outputs" }, ...facts.outputs.map((each) => make("li", { "data-output": each.name },
    make("strong", { text: each.name }), each.platform ? make("span", { text: ` (platform: ${each.platform})` }) : undefined,
    each.error ? make("p", { class: "build", text: each.error }) : undefined,
    each.files?.length ? make("ul", {}, ...each.files.map((file) => make("li", {}, make("a", { href: `/file/${file.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener", text: file })))) : each.files ? make("p", { text: "No files." }) : undefined))));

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
  values.length ? table(["Role", "Value", "Set in"], values.map((each) => [each.path, each.palette ? `${each.value} (${each.palette})` : each.value, each.set]), { class: "overrides" }) : make("p", { text: "The theme sets none." }))));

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
