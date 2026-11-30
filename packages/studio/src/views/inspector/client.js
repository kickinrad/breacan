// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The inspector, beside the compare row and the platform tabs. A click on a part in any frame, or Enter on a part
// that has the focus, opens it, through the compare view's onFrameLoad and each renderer's anatomy table; a spot that
// holds several parts, such as a slider's track, fill and thumb, lists them to pick from. For a keyboard, it lists the
// chosen component's parts: Enter on one opens it, and Esc closes it. It shows each property's component token, role,
// value and origin, and the part's contrast pair, and edits a role through the Palette page's `edit`, saying first
// which table it writes and how many parts use the role. The part sits in the hash as `part`.
import { $, make, region } from "/client/dom.js";
import { go } from "/client/route.js";
import { onFrameLoad } from "/views/compare/client.js";
import { edit, keeping } from "/views/editor/client.js";

export const order = 80;

const HEX = /^#[0-9a-fA-F]{6}$/;
let state;
let route;
let shown = false;
// The parts one spot holds, while the person picks one: [{ path, part }].
let choices;
// The last answer from /api/inspect, and the number of the request that gets to draw.
let details;
let asked = 0;
// Each property's reason its last edit was not saved, by part, mode and property, kept across the redraw the edit's
// refresh brings.
const reasons = new Map();

const components = () => state.inspector.components;
const isComponent = (name) => Object.hasOwn(components(), name);

// The part in the hash, as the whole path: a component's page leaves out its own name.
const fullPath = () => {
  if (!route?.part) return undefined;
  const [first] = route.part.split(".");
  if (isComponent(first)) return route.part;
  return route.view === "component" ? `${route.name}.${route.part}` : undefined;
};
const hashPart = (path) => (route.view === "component" && path.startsWith(`${route.name}.`) ? path.slice(route.name.length + 1) : path);
const componentShown = () => fullPath()?.split(".")[0] ?? (route.view === "component" ? route.name : undefined);

// An instance's part as a path: the axis values its data-variant gives that are not the axis's default, then the part,
// then the states its data-state gives.
const pathOf = (component, variant, part, states) => {
  const given = Object.fromEntries((variant ?? "").split(" ").filter(Boolean).map((each) => each.split("=")));
  const marks = components()[component].axes.filter(([axis, values]) => given[axis] && given[axis] !== values[0]).map(([axis]) => given[axis]);
  return [component, ...marks, part, ...states].join(".");
};

const anatomies = new Map();
const anatomyOf = (renderer) => {
  if (!anatomies.has(renderer)) {
    anatomies.set(renderer, fetch(`/api/anatomy?renderer=${encodeURIComponent(renderer)}`).then(async (response) => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error ?? `studio answered ${response.status}`);
      return body;
    }));
    anatomies.get(renderer).catch(() => anatomies.delete(renderer));
  }
  return anatomies.get(renderer);
};

// The parts drawn at an element: the nearest element up from it that the anatomy table names, each part with the
// instance it belongs to. A part outside its instance's root, such as a dialog's backdrop, takes the page's first
// instance of its component.
const partsAt = (target, anatomy) => {
  const doc = target.ownerDocument;
  for (let element = target; element && element !== doc.documentElement; element = element.parentElement) {
    const instance = element.closest("[data-component][data-variant]");
    const names = instance ? [instance.dataset.component] : Object.keys(anatomy);
    const found = names.flatMap((component) => Object.entries(anatomy[component] ?? {})
      .filter(([, selectors]) => selectors.some((each) => element.matches(each.selector)))
      .map(([part]) => ({ component, part, instance: instance ?? doc.querySelector(`[data-component="${CSS.escape(component)}"][data-variant]`) })));
    if (!found.length) continue;
    return found.map(({ component, part, instance: at }) => {
      // The states the part shows: its own element's data-state (a tab's), else its instance's.
      const marked = element.closest("[data-state]");
      const states = ((at && at.contains(marked) ? marked : at)?.dataset.state ?? "").split(" ").filter(Boolean);
      return { part, path: pathOf(component, at?.dataset.variant, part, states) };
    });
  }
  return [];
};

const open = (path) => { choices = undefined; go(route, { part: hashPart(path) }); };
const close = () => {
  const part = details?.part;
  choices = undefined;
  if (route.part) go(route, { part: undefined });
  else paint();
  // The focus goes back to the part's entry in the list, where a keyboard user left it.
  (document.getElementById(`inspect-part-${part}`) ?? $("inspector")).focus();
};

const pick = async (target, renderer) => {
  if (!shown) return;
  let anatomy;
  try { anatomy = await anatomyOf(renderer); }
  catch (error) { choices = undefined; details = { error: `Cannot read the ${renderer} frame's parts: ${error.message}` }; return paint(); }
  const found = partsAt(target, anatomy);
  if (!found.length) return;
  if (found.length === 1) return open(found[0].path);
  choices = found;
  paint();
  $("inspector").querySelector(".choices button")?.focus();
};

onFrameLoad((iframe, doc, renderer) => {
  // In the frames a click inspects, so a frame's own links and controls do not act.
  doc.addEventListener("click", (event) => { if (!shown) return; event.preventDefault(); event.stopPropagation(); pick(event.target, renderer); }, true);
  doc.addEventListener("keydown", (event) => {
    if (!shown) return;
    if (event.key === "Enter") { event.preventDefault(); pick(event.target, renderer); }
    if (event.key === "Escape" && (route.part || choices)) close();
  }, true);
});

// Esc closes the inspector from anywhere on studio's page; the frames' own listener covers a focus inside a frame.
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && shown && (route.part || choices)) { event.preventDefault(); close(); }
});

const ORIGIN = {
  theme: () => "theme.toml",
  kit: () => "a kit theme.toml starts from",
  base: (set) => `the base ${set}`,
  input: (set) => `the input ${set}`,
  spec: () => "the component spec",
};

// A role's edit: what saving writes, its field, Save, and Reset when the theme sets the role in that table. A colour
// takes a palette name, offered from the mode's palette, or a hex.
const editor = (row) => {
  const mode = state.editor.modes.find((each) => each.name === details.mode);
  const own = mode?.set.roles[row.role];
  const id = `inspect-${row.property}`;
  const colour = row.type === "color";
  const field = make("input", { id, type: row.type === "number" ? "number" : "text", step: row.type === "number" ? "any" : undefined, list: colour ? `${id}-palette` : undefined,
    value: own ?? (colour ? row.value : "") ?? "", placeholder: colour ? undefined : row.value, spellcheck: "false", "aria-describedby": `${id}-writes` });
  const key = `${details.path} ${details.mode} ${row.property}`;
  const reason = make("p", { class: "reason", role: "alert", id: `${id}-reason`, text: reasons.get(key) ?? "" });
  const send = async (value) => {
    const { mode: sent } = details;
    reasons.delete(key);
    reason.textContent = "";
    const refused = await edit(sent, "roles", row.role, value);
    if (!refused) return;
    reasons.set(key, refused);
    // The refusal's refresh may have drawn the form again, or another part may show now.
    const shownReason = `${details.path} ${details.mode} ${row.property}` === key && document.getElementById(`${id}-reason`);
    if (shownReason) shownReason.textContent = refused;
  };
  const typed = (given) => (row.type === "number" ? Number(given) : colour && HEX.test(given) ? given.toLowerCase() : given);
  return make("form", { class: "edit", onsubmit: (event) => {
    event.preventDefault();
    const given = field.value.trim();
    if (!given) { reason.textContent = "Type a value first."; return; }
    send(typed(given));
  } },
  make("p", { class: "writes", id: `${id}-writes`, text: `Saving writes ${row.role} in ${row.writes}. ${row.uses === 1 ? "1 part uses" : `${row.uses} parts use`} this role.` }),
  make("label", { for: id, text: colour ? "A palette name or a hex" : row.type === "number" ? "A number" : "A length in px or rem" }),
  field,
  colour && make("datalist", { id: `${id}-palette` }, ...Object.keys(mode?.palette ?? {}).map((name) => make("option", { value: name }))),
  make("button", { type: "submit", id: `${id}-save`, text: "Save" }),
  own !== undefined && make("button", { type: "button", id: `${id}-reset`, text: "Reset", title: `Removes ${row.role} from ${row.writes}, so the inherited value returns.`, onclick: () => send(null) }),
  reason);
};

const property = (row) => make("section", { class: "property", "data-property": row.property, "aria-labelledby": `inspect-${row.property}-heading` },
  make("h4", { id: `inspect-${row.property}-heading`, text: row.property }),
  make("dl", {},
    make("dt", { text: "Token" }), make("dd", {}, make("code", { text: row.token })),
    make("dt", { text: "Role" }), make("dd", { class: "role", "data-role": row.role }, row.role ? make("code", { text: row.role }) : "None: the spec sets the value"),
    make("dt", { text: "Value" }), make("dd", { class: "value" }, row.value && HEX.test(row.value) && make("span", { class: "swatch", style: `background: ${row.value}`, "aria-hidden": "true" }), make("code", { text: row.value ?? "Not a single value" })),
    make("dt", { text: "Set by" }), make("dd", { "data-origin": row.origin, text: ORIGIN[row.origin](row.set) })),
  row.writes && editor(row));

const detailsOf = () => {
  if (details.error) return [make("p", { class: "reason", role: "alert", text: details.error })];
  const extra = [...Object.entries(details.variant).filter(([axis, value]) => components()[details.component].axes.find(([name]) => name === axis)[1][0] !== value).map(([, value]) => value), ...details.states];
  const pair = details.contrast;
  return [
    make("div", { class: "head" },
      make("h3", { id: "inspect-heading", text: `${details.component} ${details.part}` }),
      make("button", { type: "button", class: "close", text: "Close", title: "Esc", onclick: close })),
    make("p", { class: "where", text: `${extra.length ? `${extra.join(", ")}. ` : ""}In the ${details.mode} mode.` }),
    pair && make("p", { class: "contrast", "data-ratio": pair.ratio, text: `${pair.fg} on ${pair.bg} reads ${pair.ratio === undefined ? "at no measurable ratio" : `${pair.ratio}:1`}${pair.floor ? `, and needs ${pair.floor}:1` : ""}.` }),
    ...details.properties.map(property),
  ];
};

const paint = () => {
  const aside = region("inspector", "side", { "aria-label": "Inspector", tabindex: "-1" });
  aside.hidden = !shown;
  if (!shown) return;
  const component = componentShown();
  const list = component && make("nav", { class: "parts", "aria-label": `Parts of ${component}` },
    make("h2", { text: `${component} parts` }),
    make("ul", {}, ...components()[component].parts.map((part) => make("li", {}, make("button", {
      type: "button", id: `inspect-part-${part}`, "data-part": part, "aria-pressed": String(fullPath() === `${component}.${part}`), text: part,
      onclick: () => open(`${component}.${part}`),
    })))));
  const pickFrom = choices && make("section", { class: "choices", "aria-label": "Parts here" },
    make("p", { text: `This spot holds ${choices.length} parts. Pick one.` }),
    make("ul", {}, ...choices.map((each) => make("li", {}, make("button", { type: "button", id: `inspect-choice-${each.part}`, "data-part": each.part, text: each.part, onclick: () => open(each.path) })))));
  const body = details?.error || (details && details.path === fullPath()) ? detailsOf()
    : route.part ? []
      : [make("p", { class: "hint", text: "Click a part in a frame, or pick one from the list." })];
  aside.replaceChildren(...[pickFrom, list, make("div", { class: "details", "aria-live": "polite" }, ...body)].filter(Boolean));
};

// Reads the part in the hash from the server, in the route's mode, and draws it; an answer to an older request is dropped.
const load = async () => {
  const path = fullPath();
  // Any request still out is for a part no longer asked for.
  const number = ++asked;
  if (!path) { details = route.part ? { error: `No part "${route.part}" here: a screen's part names its component, such as button.root.` } : undefined; return keeping(paint); }
  let next;
  try {
    const response = await fetch(`/api/inspect?part=${encodeURIComponent(path)}&mode=${encodeURIComponent(route.mode)}`);
    const body = await response.json();
    next = response.ok ? body : { error: body.error ?? `studio answered ${response.status}`, path };
  } catch (error) { next = { error: `Cannot read the part from studio (${error.message}).`, path }; }
  if (number !== asked) return;
  details = next;
  keeping(paint);
};

/** Keeps the state; a redraw after a build reads the part again, so it shows the new build's values. */
export const draw = (next) => {
  state = next;
  if (route && shown) load();
};

export const update = (next, page) => {
  const before = route;
  route = next;
  shown = page.view === "screen" || page.view === "component";
  if (!before || before.part !== route.part || before.mode !== route.mode || before.name !== route.name || before.view !== route.view) {
    if (before && (before.name !== route.name || before.view !== route.view)) choices = undefined;
    reasons.clear();
    return load();
  }
  keeping(paint);
};
