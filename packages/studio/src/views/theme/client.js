// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page: the theme's facts. It opens on the three layers a build draws from (what the theme starts from, what
// theme.toml sets, and the platforms), then lists the check's problems, the base chain, the modes, each platform's chain,
// dial and coverage, every output with the files it wrote, the contrast exceptions, and every value the theme sets over
// its base. The shell's state holds the first three; /api/theme holds the rest.
import { layerName, make, region } from "/client/dom.js";

export const order = 10;
export const pages = () => [{ view: "theme", label: "Theme" }];

const KINDS = { opaque: "Values to review", scheme: "Scheme", receipt: "Files", build: "Build" };

let state;
// The state a page was drawn from, and the one the facts were fetched for, so a redraw fetches only when the theme changed.
let version = 0;
let fetched = -1;
let visible = false;
let facts;

const table = (head, rows, attributes = {}, caption) => make("table", attributes,
  caption ? make("caption", { text: caption }) : undefined,
  make("thead", {}, make("tr", {}, ...head.map((each) => make("th", { scope: "col", text: each })))),
  make("tbody", {}, ...rows.map((cells) => make("tr", {}, ...cells.map((cell) => make("td", {}, cell))))));
// A fact that could not be read says why. While theme.toml does not build, the Check section holds the reason, once.
const failure = (each) => make("p", { class: "build", text: state.problem ? "Not read while theme.toml does not build." : each.error });
const section = (id, title, ...children) => make("section", { id: `theme-${id}`, "aria-labelledby": `theme-${id}-heading` }, make("h3", { id: `theme-${id}-heading`, text: title }), ...children);
// Where a long path may break: after a dot or a slash, or before a bracket, never inside a name.
const breakable = (text) => text.split(/(?<=[./\]])|(?=\[)/).flatMap((piece, at) => (at ? [document.createElement("wbr"), piece] : [piece]));
// studio rebuilds when theme.toml changes, so a message that tells the reader to run `breacan build` says what happened only.
const plain = (message) => message.replace(/[;,]?\s*(?:change the kit's inputs and )?run breacan build(?: to make it, then commit it)?\.?$/, "").trim();
// A field on the Palette page takes the focus, so a link from here lands on it, not on the top of the page: a role's
// row by its path, or a colour by the id of its field.
const focusField = (field) => {
  const control = field.role !== undefined
    ? [...document.querySelectorAll("#editor [data-role]")].find((each) => each.dataset.role === field.role)?.querySelector("select, input")
    : document.getElementById(field.id);
  if (!control) return;
  // A group the Palette page keeps folded opens first, or the field is hidden and takes no focus.
  for (let group = control.closest("details"); group; group = group.parentElement?.closest("details")) group.open = true;
  control.focus();
  control.scrollIntoView({ block: "center" });
};
const openField = (field) => () => {
  const wait = () => setTimeout(() => focusField(field), 50);
  window.addEventListener("hashchange", wait, { once: true });
  setTimeout(() => { window.removeEventListener("hashchange", wait); focusField(field); }, 300);
};
// A link to a place in studio: a role or a colour on the Palette page, or a part in the inspector.
const link = (target, text, field) => (target ? make("a", { href: `#${new URLSearchParams(target)}`, onclick: field ? openField(field) : undefined }, ...(typeof text === "string" ? breakable(text) : [text])) : text);

// The build's own message, less the wall of pairs that the groups below hold.
const lead = (message, grouped) => (grouped ? message.split("\n")[0].replace(/: the mode "[^"]*"( of the platform \S+)? does not hold:$/, ".") : message);

// Each place a pair fails in with its own ratio: a platform reads the same colours differently.
const places = (where) => where.map((each) => `${each.at} ${each.reads}:1`).join(", ");
const contrastRows = (roles) => make("div", { "data-kind": "contrast" }, make("h4", { text: "Contrast" }),
  ...roles.map((each) => make("details", { class: "contrast", "data-role": each.role },
    make("summary", {}, link({ view: "palette", mode: each.mode || state.modes[0]?.name || "" }, each.role, { role: each.role }), ` is below its floor on ${each.pairs.length || each.parts.length} ${(each.pairs.length || each.parts.length) === 1 ? "pair" : "pairs"}`),
    make("ul", { class: "pairs" },
      ...each.pairs.map((pair) => make("li", { text: `On ${pair.on}, needs ${pair.floor}:1: ${places(pair.where)}.` })),
      ...each.parts.map((part) => make("li", {}, "Reaches ", link(part.link, part.token), ` on ${part.on}: ${places(part.where)}.`))))));

// The files differ from the receipt, so a rebuild writes them again; a hand edit to an output is lost with it.
const rebuild = () => {
  const answer = make("span", { id: "theme-rebuild-answer", role: "status" });
  const button = make("button", { type: "button", id: "theme-rebuild", text: "Rebuild", onclick: async () => {
    button.disabled = true;
    answer.textContent = "Rebuilding.";
    try {
      const response = await fetch("/api/rebuild", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = await response.json();
      answer.textContent = response.ok ? "Rebuilt." : body.error;
    } catch (error) { answer.textContent = `Cannot reach studio (${error.message}).`; }
    button.disabled = false;
  } });
  return make("p", {}, button, " Rebuilding writes the outputs again, so an edit by hand to one is lost. ", answer);
};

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
      make("ul", { class: "problems" }, ...problems.filter((one) => one.kind === kind).map((one) => make("li", { "data-kind": one.kind, text: plain(one.message) })))));
  }
  if (problems.some((one) => one.kind === "receipt")) shown.push(rebuild());
  return shown.length ? make("div", {}, ...shown) : make("p", { text: "Check passes: every mode holds, and every file matches the receipt." });
};

const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const dialLine = (dial) => (dial ? Object.entries(dial).map(([key, value]) => `${key} ${value === "" ? "none" : value}`).join(", ") : "no dial");
// A link to a section of this page, which scrolls there: the address holds the route, so a bare #id would leave the page.
const toSection = (id, text) => make("a", { href: "#view=theme", onclick: (event) => {
  event.preventDefault();
  const target = document.getElementById(`theme-${id}-heading`);
  target?.scrollIntoView({ block: "start" });
  target?.setAttribute("tabindex", "-1");
  target?.focus({ preventScroll: true });
} }, text);

// The three layers a build draws from, left to right: the base the theme starts from, the values theme.toml sets over it,
// and each platform the outputs apply on top. Each title links to the section below that holds its detail.
const layers = () => {
  const written = state.themeParsed === false ? unparsed() : make("p", { "data-part": "values" }, facts.overrides.map(({ mode, values }) => `${mode}: ${count(values.length, "value")}`).join(", "));
  const exceptionCount = facts.contrast.error ? undefined : facts.contrast.exceptions.length;
  const files = (name) => (Array.isArray(facts.outputs) ? facts.outputs.filter((each) => (name === undefined ? each.platform === undefined : each.name === name)).flatMap((each) => each.files ?? []).length : undefined);
  const wrote = (number) => (number === undefined ? "" : `, ${count(number, "file")}`);
  const own = state.renderers.filter((name) => !state.platformOf[name]);
  return make("section", { id: "theme-layers", "aria-label": "Layers" },
    make("ol", { class: "layers" },
      make("li", { "data-layer": "base" }, make("h3", {}, toSection("bases", "Starts from")),
        make("p", { "data-part": "roles" }, `${count(facts.roles.fromBase, "role")} from `, make("span", { id: "theme-layers-chain", text: state.bases.join(" ← ") })),
        facts.theme.error ? failure(facts.theme) : undefined),
      make("li", { "data-layer": "theme" }, make("h3", {}, toSection("overrides", "Your theme")),
        state.themeParsed === false ? undefined : make("p", { "data-part": "set", text: `${count(facts.roles.set, "role")} set, plus ${count(facts.roles.palette, "palette colour")}` }), written,
        exceptionCount === undefined ? failure(facts.contrast) : make("p", { "data-part": "exceptions", text: count(exceptionCount, "contrast exception") })),
      make("li", { "data-layer": "platforms" }, make("h3", {}, toSection("platforms", "Platforms")),
        facts.platforms.error ? failure(facts.platforms) : make("ul", {},
          ...facts.platforms.map((each) => make("li", { "data-platform": each.platform, text: `${each.platform}: ${each.error ? "not read" : dialLine(each.dial)}${wrote(Array.isArray(facts.outputs) ? facts.outputs.filter((output) => output.platform === each.platform).flatMap((output) => output.files ?? []).length : undefined)}` })),
          ...own.map((name) => make("li", { "data-platform": "", "data-renderer": name, text: `${name}: as is, it draws your theme with no platform${wrote(files(name))}` }))))));
};

const bases = () => section("bases", "Bases",
  make("p", { id: "theme-chain", text: state.bases.join(" ← ") }),
  facts.theme.error ? failure(facts.theme) : make("p", { text: facts.theme.kits.length ? `Kits: ${facts.theme.kits.map((kit) => kit.name).join(", ")}` : "No kits." }));

// What a section says when theme.toml does not parse: its modes and values come from the text, which has none to read.
const unparsed = () => make("p", { class: "build", text: "Not read while theme.toml does not parse." });
const modes = () => section("modes", "Modes", state.themeParsed === false ? unparsed() : table(["Mode", "Scheme", "Media"], state.modes.map((each, at) => [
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
  // The Check section already says a file differs from the receipt, so an output says it only when Check does not.
  const said = (facts.check.others.some((one) => one.kind === "receipt"));
  const worth = (error) => error && !(said && /^breacan\.receipt\.json (is out of date|is missing|is not a receipt|is from an older engine)|^a build is running/.test(error));
  // An error that most outputs share is said once above the list.
  const counts = new Map();
  for (const each of facts.outputs) if (worth(each.error)) counts.set(each.error, (counts.get(each.error) ?? 0) + 1);
  const shared = [...counts].filter(([, count]) => count > 1).map(([error]) => error);
  return section("outputs", "Outputs", make("p", { text: "Each file opens in a new tab, as plain text." }), ...shared.map((error) => make("p", { class: "build", text: plain(error) })),
    // Each output sits under the platform it serves; an output with none sits under "Your theme".
    ...[...new Set(facts.outputs.map((each) => each.platform ?? ""))].sort((a, b) => (a === "" ? -1 : b === "" ? 1 : 0)).map((platform) => make("div", { class: "group", "data-layer": platform || "theme" },
      make("h4", { text: layerName(platform || undefined) }),
      make("ul", { class: "outputs" }, ...facts.outputs.filter((each) => (each.platform ?? "") === platform).map((each) => make("li", { "data-output": each.name },
        make("strong", { text: each.name }),
        worth(each.error) && !shared.includes(each.error) ? make("p", { class: "build", text: plain(each.error) }) : undefined,
        each.files?.length ? make("ul", {}, ...each.files.map((file) => make("li", {}, make("a", { href: `/file/${file.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener" }, ...breakable(file), make("span", { class: "hint", text: " (opens in a new tab)" }))))) : each.files ? make("p", { text: "No files." }) : undefined))))));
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

const overrides = () => section("overrides", "Values the theme sets", ...(state.themeParsed === false ? [unparsed()] : facts.overrides.map(({ mode, values }) => make("div", { "data-mode": mode },
  make("h4", { text: mode }),
  values.length ? table(["Role", "Value", "Set in"], values.map((each) => [each.link ? link(each.link, each.path, each.focus) : make("span", {}, ...breakable(each.path)), each.palette ? `${each.value} (${each.palette})` : each.value, make("span", {}, ...breakable(`[${each.table}]`))]), { class: "overrides" }, `Values set for the mode ${mode}.`) : make("p", { text: "The theme sets none." })))));

const show = () => {
  const root = region("theme", "main", { "aria-labelledby": "theme-heading" });
  root.replaceChildren(make("h2", { id: "theme-heading", text: "Theme" }), ...(facts ? [layers()] : []), section("check", "Check", checks()), ...(facts ? [bases(), modes(), platforms(), outputs(), exceptions(), overrides()] : [make("p", { text: "Reading the theme." })]));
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
