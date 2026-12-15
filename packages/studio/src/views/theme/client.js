// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page, where studio opens: a specimen of the theme. It shows the theme's name in its own display face, its
// foundation and kits, the check, each mode's colour roles drawn in that mode, the palette (a colour opens an editor
// that writes it in the header's mode), the brand assets on the header mode's surface, the type scale in its real faces, corners, spacing, live components with
// their source badges, and the guidance chain. /api/theme holds the facts; the shell's state the rest.
import { kindName, layerName, make, plain, region, sourceBadge, status } from "/client/dom.js";
import { colourPair, edit, list, openRow, reachOf, refusal } from "/views/values/client.js";

export const order = 10;
export const pages = () => [{ view: "theme", place: "theme", label: "Theme" }];

// The colour roles in groups, each drawn as a sample: a fill with the text that reads on it, or text on its surface.
const COLOUR_GROUPS = [
  ["Surfaces", ["surface.default", "surface.raised", "surface.overlay", "surface.sunken", "surface.inverse"]],
  ["Text", ["text.default", "text.muted", "text.subtle", "text.accent", "text.danger", "text.inverse"]],
  ["Accents", ["accent.default", "accent.muted", "accent-2.default", "accent-2.muted", "accent-3.default", "accent-3.muted"]],
  ["Status", ["status.danger.default", "status.success.default", "status.warning.default", "status.info.default", "status.danger.muted", "status.success.muted", "status.warning.muted", "status.info.muted"]],
  ["Fills and lines", ["fill.default", "fill.muted", "border.default", "border.strong", "focus"]],
];
// The palette's groups, by what a colour's roles colour: a colour some accent role uses is an accent, whatever else
// uses it. Judgment: accents and status colours read first, since a designer looks for the brand colours.
const PALETTE_GROUPS = [["accents", "Accents"], ["status", "Status colours"], ["neutrals", "Surfaces and text"], ["on", "On colours"], ["unused", "Not used by a role"]];
const familyOf = (role) => {
  const head = role.split(".")[1];
  if (head.startsWith("on-")) return "on";
  if (head === "accent" || head.startsWith("accent-")) return "accents";
  return head === "status" ? "status" : "neutrals";
};
const groupFor = (uses = []) => PALETTE_GROUPS.map(([key]) => key).find((key) => uses.some((role) => familyOf(role) === key)) ?? "unused";

let state;
let route;
// The state a page was drawn from, and the one the facts were fetched for, so a redraw fetches only when the theme changed.
let version = 0;
let fetched = -1;
let visible = false;
let facts;
// The palette colour whose editor is open, and its last edit that did not save, { name, mode, value, outcome }, shown
// in its editor until the next edit or a change of mode.
let editing;
let refused;

const count = (number, noun) => `${number} ${noun}${number === 1 ? "" : "s"}`;
const failure = (each) => make("p", { class: "build", text: state.problem ? "Not read while theme.toml does not build." : each.error });
const section = (id, title, ...children) => make("section", { id: `theme-${id}`, class: "block", "aria-labelledby": `theme-${id}-heading` }, make("h3", { id: `theme-${id}-heading`, text: title }), ...children);
// Where a long path may break: after a dot or a slash, or before a bracket, never inside a name.
const breakable = (text) => text.split(/(?<=[./\]])|(?=\[)/).flatMap((piece, at) => (at ? [document.createElement("wbr"), piece] : [piece]));
// Inline code in guidance text, between backticks.
const inline = (text) => text.split(/`([^`]+)`/).map((piece, at) => (at % 2 ? make("code", { text: piece }) : piece.replace(/\*\*([^*]+)\*\*/g, "$1")));

// A role links to its row of Tokens, which opens with the role's control and the focus on it.
const roleLink = (role, mode, text = role) => make("a", { href: `#${new URLSearchParams({ view: "values", mode })}`, onclick: () => openRow(role) }, ...breakable(text));
const partLink = (target, text) => (target ? make("a", { href: `#${new URLSearchParams(target)}` }, ...breakable(text)) : text);

// The build's own message, less the wall of pairs that the groups below hold.
const lead = (message, grouped) => (grouped ? message.split("\n")[0].replace(/: the mode "[^"]*"( of the system \S+)? does not hold:$/, ".") : message);
const places = (where) => where.map((each) => `${each.at} ${each.reads}:1`).join(", ");
const contrastRows = (roles) => make("div", { "data-kind": "contrast" }, make("h4", { text: "Contrast" }),
  ...roles.map((each) => make("details", { class: "contrast", "data-role": each.role },
    make("summary", {}, roleLink(each.role, each.mode || state.modes[0]?.name || ""), ` fails contrast on ${count(each.pairs.length || each.parts.length, "pair")}`),
    make("ul", { class: "pairs" },
      ...each.pairs.map((pair) => make("li", { text: `On ${pair.on}, needs ${pair.floor}:1: ${places(pair.where)}.` })),
      ...each.parts.map((part) => make("li", {}, "Reaches ", partLink(part.link, part.token), ` on ${part.on}: ${places(part.where)}.`))))));

// The files differ from the receipt, so a rebuild writes them again; a hand edit to an output is lost with it.
const rebuild = () => {
  const answer = make("span", { id: "theme-rebuild-answer", role: "status" });
  const button = make("button", { type: "button", id: "theme-rebuild", class: "button", text: "Rebuild", onclick: async () => {
    button.disabled = true;
    answer.textContent = "Rebuilding.";
    try {
      const response = await fetch("/api/rebuild", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const body = await response.json();
      answer.textContent = response.ok ? "Rebuilt." : body.error;
    } catch (error) { answer.textContent = `Cannot reach studio (${error.message}).`; }
    button.disabled = false;
  } });
  return make("p", { class: "rebuild" }, button, " Rebuilding writes the files again, so an edit by hand to one is lost. ", answer);
};

// What the check finds, in full, under the status: the build's message, the contrast pairs by role, the rest by kind.
const checks = () => {
  const groups = facts?.check;
  const problems = (groups ? groups.others : state.problems).filter((one) => !(state.problem && one.kind === "build"));
  const shown = [];
  if (state.problem) shown.push(make("pre", { class: "build", text: lead(state.problem, groups?.roles.length > 0) }));
  if (groups?.roles.length) shown.push(contrastRows(groups.roles));
  // Every kind the check finds shows, the core's and each addon's: contrast pairs lead, the rest follow in the order found.
  const kinds = [...new Set(problems.map((one) => one.kind))];
  for (const kind of kinds) {
    shown.push(make("div", { "data-kind": kind }, make("h4", { text: kindName(kind) }),
      make("ul", { class: "problems" }, ...problems.filter((one) => one.kind === kind).map((one) => make("li", { "data-kind": one.kind, text: plain(one.message) })))));
  }
  if (problems.some((one) => one.kind === "receipt")) shown.push(rebuild());
  return shown;
};

// The head: the theme's name in its display face, its foundation and kits, and the check's verdict.
const head = () => {
  const display = facts?.specimen?.type?.find((each) => each.name === "display");
  const problems = checks();
  const passes = !state.problem && !state.problems.length;
  const verdict = state.problem ? "Build fails" : passes ? "Check passes" : count(state.problems.length, "problem");
  const modes = state.modes.map((each) => each.name);
  return [
    make("div", { class: "specimen-head" },
      make("div", {},
        make("h2", { id: "theme-heading", style: display ? `font: ${display.font}; letter-spacing: ${display.tracking}` : undefined, text: state.name }),
        make("p", { class: "lede", id: "theme-sources" },
          ...(state.foundation ? [make("span", { text: `Foundation: ${state.foundation.name}` })] : []),
          ...state.kits.map((kit) => make("span", { class: "kit", text: kit })))),
      make("div", { class: `verdict${passes ? "" : " problem"}`, id: "theme-verdict" },
        make("strong", { text: verdict }),
        make("span", { text: passes ? `Every colour reads clearly in ${list(modes)}.` : state.problem ? "The theme does not build, so studio shows the last build that did." : "Each problem shows here with what it reaches." }),
        ...(passes ? [] : [make("a", { id: "theme-review", href: "#view=theme&review=open", text: "Review" })]))),
    ...(problems.length ? [section("check", "Check", ...problems)] : []),
  ];
};

// One mode's colour roles, drawn on that mode's own surface.
const colourMode = (mode) => {
  const roles = mode.roles;
  const value = (name) => roles[`color.${name}`]?.value;
  const on = (name) => value(name.replace(/^(accent(?:-\d)?|status\.\w+)\./, (_, family) => `on-${family}.`));
  // A role that follows another until the theme sets it, such as a second accent, shows once it differs.
  const shown = (name) => value(name) !== undefined && !(/^accent-\d/.test(name) && value(name) === value(name.replace(/-\d/, "")));
  const sample = (name) => {
    if (name.startsWith("text.")) return { background: value(name === "text.inverse" ? "surface.inverse" : "surface.default"), color: value(name) };
    if (name.startsWith("surface.")) return { background: value(name), color: value(name === "surface.inverse" ? "text.inverse" : "text.default") };
    if (name.startsWith("border.") || name === "focus") return { background: value("surface.default"), color: value("text.default"), border: `2px solid ${value(name)}` };
    if (name.startsWith("fill.")) return { background: value(name), color: value("text.default") };
    return { background: value(name), color: on(name) ?? value("text.default") };
  };
  const style = (each) => Object.entries(each).filter(([, given]) => given).map(([key, given]) => `${key}: ${given}`).join("; ");
  return make("div", { class: "mode", "data-mode": mode.name, style: style({ background: value("surface.default"), color: value("text.default"), "--line": value("border.default"), "--raised": value("surface.raised") }) },
    make("h4", {}, make("span", { class: "name", text: mode.name }), make("span", { text: mode.scheme === "dark" ? "Dark" : "Light" })),
    ...COLOUR_GROUPS.map(([label, names]) => [label, names.filter(shown)]).filter(([, names]) => names.length).map(([label, names]) => make("div", { class: "group" },
      make("h5", { text: label }),
      make("ul", { class: "chips" }, ...names.map((name) => make("li", { class: "chip", "data-role": `color.${name}` },
        make("span", { class: "sample", style: style(sample(name)), "aria-hidden": "true", text: "Aa" }),
        make("span", { class: "label" }, roleLink(`color.${name}`, mode.name, name), make("code", { text: value(name) }))))))));
};

// Who set the colour roles, in the default mode: the theme's, each kit's, and the foundation's.
const sourceCounts = (mode) => {
  const tally = new Map();
  for (const role of Object.values(mode.roles)) if (role.source) tally.set(role.source, (tally.get(role.source) ?? 0) + 1);
  return [...tally].sort(([a], [b]) => (a === state.theme ? -1 : b === state.theme ? 1 : 0)).map(([source, number]) => `${number} from ${source}`).join(" · ");
};

// Where the values come from, or why that cannot be read: the values still show without it.
const colours = () => section("colours", "Colour roles",
  facts.specimen.sourcesError
    ? make("p", { class: "build", id: "theme-sources-error", role: "alert", text: state.problem
      // The check above already gives the build's message, so it is said once.
      ? "Where each value comes from is not read while theme.toml does not build."
      : `Where each value comes from cannot be read: ${facts.specimen.sourcesError}` })
    : make("p", { class: "count", text: sourceCounts(facts.specimen.modes[0]) }),
  make("div", { class: "mode-panels" }, ...facts.specimen.modes.map(colourMode)));

// The palette: each colour in every mode, side by side, and its source. Picking one opens its editor, which writes
// the colour in the mode the header shows.
const palette = () => {
  const modes = facts.specimen.modes;
  const names = [...new Set(modes.flatMap((each) => Object.keys(each.palette)))];
  const uses = (name) => state.editor.modes.flatMap((each) => each.uses[name] ?? []);
  const current = modes.find((each) => each.name === route.mode) ?? modes[0];
  const swatch = (name) => {
    const open = editing === name;
    const button = make("button", { type: "button", class: "colour", id: `swatch-${name}`, "aria-expanded": String(open), "aria-controls": open ? `palette-edit-${name}` : undefined,
      onclick: () => { editing = open ? undefined : name; show(); document.getElementById(open ? `swatch-${name}` : `palette-${name}-text`)?.focus(); } },
    make("span", { class: "halves", "aria-hidden": "true" }, ...modes.map((each) => make("span", { style: `background: ${each.palette[name]?.value ?? "transparent"}` }))),
    make("span", { class: "label" }, make("b", { text: name }), make("small", { text: current.palette[name]?.source ?? "" })));
    return make("li", { "data-palette": name }, button, open ? editor(name) : undefined);
  };
  const editor = (name) => {
    const value = current.palette[name]?.value;
    const reach = reachOf("palette", name, current.name);
    const roles = state.editor.modes.find((each) => each.name === current.name)?.uses[name] ?? [];
    return make("div", { class: "colour-editor", id: `palette-edit-${name}`, role: "group", "aria-label": `Edit ${name} in ${current.name}` },
      make("label", { for: `palette-${name}-text`, text: `${name} in ${current.name}` }),
      ...colourPair(`palette-${name}`, name, value, (hex) => send(name, hex)),
      make("p", { class: "reach", text: `${current.palette[name]?.source ?? ""}. A change holds in ${list(reach)}${roles.length ? ` and colours ${count(roles.length, "role")} there` : ""}.` }),
      ...(refused?.name === name && refused.mode === current.name ? [refusal("palette-refusal", refused.value, refused.outcome)] : []),
      make("button", { type: "button", class: "button", text: "Done", onclick: () => { editing = undefined; show(); document.getElementById(`swatch-${name}`)?.focus(); } }));
  };
  const groups = PALETTE_GROUPS.map(([key, heading]) => [key, heading, names.filter((name) => groupFor(uses(name)) === key)]).filter(([, , rows]) => rows.length);
  return section("palette", "Palette",
    make("p", { class: "note", text: `Each colour shows ${list(modes.map((each) => each.name))} side by side. Pick one to edit it in ${current.name}, the mode the header shows.` }),
    ...groups.map(([key, heading, rows]) => make("div", { class: "group", "data-group": key }, make("h4", { text: heading }), make("ul", { class: "palette" }, ...rows.map(swatch)))),
    addColour(current, names));
};
// A new colour, named and picked here, written in the mode the header shows; a refusal shows beside the form.
const addColour = (current, names) => {
  const name = make("input", { type: "text", id: "palette-new-name", placeholder: "name", "aria-label": "New colour's name", size: 10, spellcheck: "false" });
  const [picker, text] = colourPair("palette-new", "New", undefined, () => {});
  const failed = refused && refused.mode === current.name && !names.includes(refused.name);
  return make("form", { class: "colour-editor add", "aria-label": `Add a colour in ${current.name}`, onsubmit: (event) => {
    event.preventDefault();
    const given = name.value.trim();
    if (!given) return status("A new colour needs a name", true);
    // A name the palette has would overwrite that colour: its own editor changes it.
    if (names.includes(given)) return status(`${given} is already a colour; pick it above to change it`, true);
    // The picker starts black, so only a hex the person gave is sent.
    if (!/^#[0-9a-fA-F]{6}$/.test(text.value)) return status("A new colour needs a hex like #rrggbb", true);
    send(given, text.value.toLowerCase());
  } }, make("label", { for: "palette-new-name", text: `Add a colour in ${current.name}` }), name, picker, text, make("button", { type: "submit", class: "button", text: "Add" }),
  ...(failed ? [refusal("palette-new-refusal", refused.value, refused.outcome)] : []));
};
const send = async (name, hex) => {
  const mode = route.mode;
  refused = undefined;
  const outcome = await edit(mode, "palette", name, hex, "See the colour's editor.");
  refused = outcome && { name, mode, value: `${name} = ${hex}`, outcome };
  if (refused) show();
};

// The theme's brand assets on the surface of the mode the header shows: each image in the file that mode uses, a tile
// repeated to fill its box, with its name, its text and who supplied it. Nothing shows for a theme with none.
const assets = () => {
  const mode = facts.specimen.modes.find((each) => each.name === route.mode) ?? facts.specimen.modes[0];
  if (!mode.assets.length) return [];
  const value = (name) => mode.roles[`color.${name}`]?.value;
  const image = ({ key, alt, tile }) => {
    const src = `/asset/${encodeURIComponent(key)}?mode=${encodeURIComponent(mode.name)}&v=${version}`;
    return tile
      ? make("div", { class: "tile", role: "img", "aria-label": alt ?? slotName(key), "data-src": src, style: `background-image: url("${src}")` })
      : make("div", { class: "art" }, make("img", { src, alt: alt ?? slotName(key) }));
  };
  return [section("assets", "Brand assets",
    make("p", { class: "note", text: `Shown on the ${mode.name} surface, the mode the header shows.` }),
    make("ul", { class: "assets", "data-mode": mode.name, style: `background: ${value("surface.default")}; color: ${value("text.default")}; --line: ${value("border.default")}` },
      ...mode.assets.map((each) => make("li", { "data-asset": each.key }, make("figure", {}, image(each),
        make("figcaption", {}, make("strong", { text: slotName(each.key) }),
          ...(each.alt ? [make("span", { class: "alt", text: each.alt })] : []),
          ...(each.source ? [make("span", { class: "badge", text: each.source })] : []))))))) ];
};
// A slot's name in words: texture.grain reads "Texture grain".
const slotName = (key) => { const words = key.replace(/[._-]+/g, " ").trim(); return words.charAt(0).toUpperCase() + words.slice(1); };

const type = () => section("type", "Type",
  make("ul", { class: "typescale" }, ...facts.specimen.type.map((each) => make("li", { "data-style": each.name },
    make("span", { class: "meta" }, make("b", { text: each.name }), make("code", { text: `${each.size}/${each.lineHeight} · ${each.weight}${each.tracking && each.tracking !== "0px" ? ` · ${each.tracking}` : ""}` })),
    make("span", { class: "sample", style: `font: ${each.font}; letter-spacing: ${each.tracking}`, text: each.job })))));

const shapes = () => make("div", { class: "shapes" },
  section("corners", "Corners", make("ul", { class: "corners" }, ...facts.specimen.corners.map((each) => make("li", { "data-corner": each.name },
    make("span", { class: "tile", style: `border-start-start-radius: min(${each.value}, 100%)`, "aria-hidden": "true" }),
    make("span", {}, make("b", { text: each.name }), make("code", { text: each.value })))))),
  section("spacing", "Spacing", make("ul", { class: "space" }, ...facts.specimen.spacing.map((each) => make("li", { "data-space": each.name },
    make("b", { text: each.name }), make("span", { class: "space-sample", style: `inline-size: min(${each.value}, 100%)`, "aria-hidden": "true" }), make("code", { text: each.value }))))));

// The live components: each in its own frame of the output that draws the theme on its foundation, pinned to the
// header's mode, with its source as a badge from the frame's section.
const HIDDEN = "data-studio-hidden";
const liveFrames = new Map();
const pin = (iframe) => {
  const doc = (() => { try { return iframe.contentDocument?.readyState === "complete" ? iframe.contentDocument : undefined; } catch { return undefined; } })();
  if (!doc?.body || !route) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = route.mode;
  if (!doc.getElementById("studio-live")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-live", textContent: `[${HIDDEN}] { display: none !important; } [data-studio-live] > h2 { display: none; } body, main { margin: 0 !important; } main { padding: 1rem !important; }` }));
  const name = iframe.dataset.live;
  const target = doc.querySelector(`[data-component="${CSS.escape(name)}"]:not([data-variant])`);
  if (!target) return;
  target.setAttribute("data-studio-live", "");
  for (let at = target; at !== doc.body && at.parentElement; at = at.parentElement) for (const sibling of at.parentElement.children) if (sibling !== at) sibling.setAttribute(HIDDEN, "");
  const figure = iframe.closest("figure");
  const badge = sourceBadge(target, layerName(state.systemOf[facts.live.renderer], state.languages));
  figure.querySelector(".source").replaceChildren(...(badge ? [badge] : []));
  const size = () => { iframe.style.blockSize = `${Math.min(doc.documentElement.scrollHeight, 480)}px`; };
  size();
  if (!liveFrames.get(iframe)) { liveFrames.set(iframe, true); new iframe.contentWindow.ResizeObserver(size).observe(doc.body); }
};
const components = () => {
  if (!facts.live) return section("live", "Live components", make("p", { class: "note", text: "Nothing in this project draws components yet. Add breacan/web to see them here." }));
  return section("live", "Live components",
    make("ul", { class: "live" }, ...facts.live.components.map((name) => make("li", {}, make("figure", { class: "live-frame" },
      make("figcaption", {}, make("strong", { text: name }), make("span", { class: "source" })),
      make("iframe", { src: `/frame/${encodeURIComponent(facts.live.renderer)}/`, title: `${name}, live`, "data-live": name, loading: "lazy", onload: (event) => pin(event.target) }))))));
};

const guidance = () => section("guidance", "Guidance", ...(facts.guidance?.error ? [failure(facts.guidance)]
  : facts.guidance?.sections.length ? facts.guidance.sections.map((each) => make("div", { class: "rule" }, make("h4", { text: each.heading }),
    ...each.blocks.map((block) => (block.kind === "p" ? make("p", {}, ...inline(block.text)) : make("ul", {}, ...block.items.map((item) => make("li", {}, ...inline(item))))))))
    : [make("p", { class: "note", text: "No guidance yet. Write the kit's design rules in notes.md beside theme.toml, and they show here." })]));

// The faces the type scale names, loaded on studio's own page, read again after each build.
const loadFaces = () => {
  const link = document.getElementById("theme-faces") ?? document.head.appendChild(make("link", { rel: "stylesheet", id: "theme-faces" }));
  link.href = `/fonts.css?v=${version}`;
};

const show = () => {
  const root = region("theme", "main", { "aria-labelledby": "theme-heading" });
  const focused = document.activeElement?.id;
  if (!facts) { root.replaceChildren(...head(), make("p", { text: "Reading the theme." })); return; }
  // Live frames stay across a redraw, so they do not load again.
  const kept = root.querySelector("#theme-live");
  const parts = facts.specimen.error ? [failure(facts.specimen)] : [colours(), palette(), ...assets(), make("div", { class: "foundations" }, type(), shapes())];
  root.replaceChildren(...head(), ...(facts.fonts?.error ? [section("fonts", "Fonts", failure(facts.fonts))] : []), ...parts, kept && kept.dataset.version === String(version) ? kept : components(), guidance());
  root.querySelector("#theme-live").dataset.version = String(version);
  for (const iframe of root.querySelectorAll("iframe[data-live]")) pin(iframe);
  if (focused) document.getElementById(focused)?.focus();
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
    region("theme", "main").replaceChildren(make("h2", { id: "theme-heading", text: state.name }), make("p", { class: "build", text: `Cannot read the theme's facts (${error.message}).` }));
    return;
  }
  loadFaces();
  show();
};

export const draw = (next) => {
  state = next;
  version++;
  // A fresh read of the theme settles an edit whose outcome was unknown.
  if (refused?.outcome.kind === "unknown") refused = undefined;
  if (route) show();
  load();
};

export const update = (next) => {
  const before = route;
  route = next;
  region("theme", "main").hidden = route.view !== "theme";
  visible = route.view === "theme";
  if (before?.mode !== route.mode && facts) { editing = undefined; refused = undefined; show(); }
  else if (!before) show();
  load();
};
