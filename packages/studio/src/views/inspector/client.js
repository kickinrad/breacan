// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The inspector, beside the Library's frames. A click on a part in any frame, or Enter on a part
// that has the focus, opens it, through the Library view's onFrameLoad and each renderer's anatomy table; a spot that
// holds several parts, such as a slider's track, fill and thumb, lists them to pick from. For a keyboard, it lists the
// chosen component's parts: Enter on one opens it, and Esc closes it. It shows each property's component token, role,
// value and origin, and the part's contrast pair, and edits a role through the Palette page's `edit`, saying first
// the modes it reaches and how many parts use the role. In the frames it marks the part and
// outlines the other parts that use the role being edited. The part sits in the hash as `part`. A project's own screen
// in Preview is a frame like a renderer's: its anatomy table is the one its page returns, and it draws the theme's own
// values.
import { $, layerName, make, region, status } from "/client/dom.js";
import { go } from "/client/route.js";
import { columnsShown, drawerOf, onFrameLoad, refit, SCREEN_FRAME } from "/views/library/client.js";
import { edit, keeping, list, reachOf, refusal } from "/views/values/client.js";

export const order = 80;

const HEX = /^#[0-9a-fA-F]{6}$/;
let state;
let route;
let shown = false;
// On screen views (`app` / `screen`), the inspector stays collapsed until a part is picked or the toolbar toggles it.
let pinned = null;
const panelVisible = () => {
  if (!shown) return false;
  if (route?.part || choices || details?.error) return true;
  if (pinned !== null) return pinned;
  return route?.view === "component";
};
// The parts one spot holds, while the person picks one: [{ path, part }], and the mode of the frame they sit in.
let choices;
let choicesMode;
// The last answer from /api/inspect, and the number of the request that gets to draw.
let details;
let asked = 0;
// Each property's last edit that did not save, { value, outcome }, by part, mode and property, kept across redraws until the
// view changes.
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
// The part's own name in a path: the segment after the component and its axis values.
const partOf = (path) => { const [component, ...rest] = path.split("."); return rest.find((each) => components()[component]?.parts.includes(each)); };
const componentShown = () => fullPath()?.split(".")[0] ?? (route.view === "component" ? route.name : undefined);

// An instance's part as a path: the axis values its data-variant gives that are not the axis's default, then the part,
// then the states its data-state gives.
const pathOf = (component, variant, part, states) => {
  const given = Object.fromEntries((variant ?? "").split(" ").filter(Boolean).map((each) => each.split("=")));
  const marks = components()[component].axes.filter(([axis, values]) => given[axis] && given[axis] !== values[0]).map(([axis]) => given[axis]);
  return [component, ...marks, part, ...states].join(".");
};

// A frame's anatomy table: a renderer's, or a screen's own, which the next build may change.
const anatomies = new Map();
const isScreen = (frame) => frame?.startsWith(SCREEN_FRAME);
const anatomyOf = (renderer) => {
  if (!anatomies.has(renderer)) {
    const address = isScreen(renderer) ? `/api/anatomy/screen?name=${encodeURIComponent(renderer.slice(SCREEN_FRAME.length))}` : `/api/anatomy?renderer=${encodeURIComponent(renderer)}`;
    anatomies.set(renderer, fetch(address).then(async (response) => {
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
      .filter(([, selectors]) => selectors.some((each) => element.matches(each.selector) && draws(element, each)))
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

// Each frame's page, as it last loaded, by its iframe, for marking the part: a column shows a frame per mode shown.
const docs = new Map();
// The page of a renderer's frame in a mode, else in any mode.
const docOf = (renderer, mode) => {
  const found = [...docs].filter(([iframe, doc]) => iframe.dataset.renderer === renderer && doc.defaultView);
  return (found.find(([iframe]) => iframe.dataset.mode === mode) ?? found[0])?.[1];
};
// The role whose parts the frames outline: the focused property's, else the first property's with an edit.
let activeRole;
const MARKS = `[data-studio-part] { outline: 3px solid Highlight !important; outline-offset: 2px; }
[data-studio-use] { outline: 2px dashed Highlight !important; outline-offset: 2px; }`;
// A part's elements in an instance. A part drawn as a pseudo-element counts only where the element draws it: a tab's
// ::after indicator has content only on the selected tab.
const draws = (element, each) => !each.pseudo || element.ownerDocument.defaultView.getComputedStyle(element, each.pseudo).content !== "none";
const elementsOf = (root, selectors) => selectors.flatMap((each) => [...(root.matches(each.selector) ? [root] : []), ...root.querySelectorAll(each.selector)].filter((element) => draws(element, each)));
// The spec's state key an element draws a property with: the largest key whose states it all shows (its own
// data-state, a tab's, else its instance's), as the server picks it.
const keyAt = (use, instance, element) => {
  const marked = element.closest("[data-state]");
  const shownStates = ((instance.contains(marked) ? marked : instance).dataset.state ?? "").split(" ").filter(Boolean);
  return Object.entries(components()[use.component].states)
    .filter(([key, parts]) => key.split(".").every((state) => shownStates.includes(state)) && parts[use.part]?.includes(use.property))
    .map(([key]) => key).sort((a, b) => a.split(".").length - b.split(".").length).at(-1) ?? "";
};
// Why the frames show no outlines, when a frame's anatomy table cannot be read.
let outlinesProblem;
const mark = async () => {
  const failed = [];
  const shownPart = shown && details && !details.error && details.path === fullPath() ? details : undefined;
  const row = (activeRole && shownPart?.properties.find((each) => each.role === activeRole)) || shownPart?.properties.find((each) => each.writes);
  for (const [iframe, doc] of docs) {
    const renderer = iframe.dataset.renderer;
    if (!doc.defaultView || !iframe.isConnected) { docs.delete(iframe); continue; }
    for (const each of doc.querySelectorAll("[data-studio-part], [data-studio-use]")) { each.removeAttribute("data-studio-part"); each.removeAttribute("data-studio-use"); }
    if (!shownPart) continue;
    let anatomy;
    try { anatomy = await anatomyOf(renderer); }
    catch (error) { failed.push(`the ${renderer} frame's parts cannot be read (${error.message})`); continue; }
    if (!doc.getElementById("studio-inspect")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-inspect", textContent: MARKS }));
    const variant = components()[shownPart.component].axes.map(([axis]) => `${axis}=${shownPart.variant[axis]}`).join(" ");
    for (const use of row?.users ?? []) {
      for (const instance of doc.querySelectorAll(`[data-component="${CSS.escape(use.component)}"][data-variant="${CSS.escape(use.variant)}"]`)) {
        for (const each of elementsOf(instance, anatomy[use.component]?.[use.part] ?? [])) if (keyAt(use, instance, each) === use.states) each.setAttribute("data-studio-use", "");
      }
    }
    for (const instance of doc.querySelectorAll(`[data-component="${CSS.escape(shownPart.component)}"][data-variant="${CSS.escape(variant)}"]`)) {
      for (const each of elementsOf(instance, anatomy[shownPart.component]?.[shownPart.part] ?? [])) { each.removeAttribute("data-studio-use"); each.setAttribute("data-studio-part", ""); }
    }
  }
  const problem = failed.length ? failed.join("; ") : undefined;
  if (problem !== outlinesProblem) { outlinesProblem = problem; if (shown) $("inspect-legend")?.replaceWith(legend()); }
};

// A part opened from a frame takes the focus to its heading, scrolled into view: on a narrow screen the inspector
// sits below the frames.
let focusOnOpen = false;
// What the inspector says when no column it can read shows: Project live draws the project's own pages.
const NOTHING = "Nothing to inspect: Project live shows your app as it is. Tick another column to inspect its parts.";
// The frame the inspector reads its values from: the one last clicked while its column shows, else the first column's.
let clicked;
const frameShown = () => {
  // Each column shown, by the output whose renderer draws it.
  const columns = columnsShown(route).map(drawerOf).filter((each) => state.renderers.includes(each) || isScreen(each));
  return columns.includes(clicked) ? clicked : columns[0];
};
// A frame as the Library names it: by its platform, by a screen's title, or as the frame that draws the theme with no platform.
const frameName = (name) => {
  if (isScreen(name)) return `the ${state.projectScreens.find((each) => `${SCREEN_FRAME}${each.name}` === name)?.title ?? name.slice(SCREEN_FRAME.length)} screen's`;
  return state.systemOf[name] ? `the ${layerName(state.systemOf[name], state.languages)}` : `your theme's ${name}`;
};

// Opens a part in a mode, the route's unless a frame of another mode was clicked; the same part from another frame
// reads that frame's values.
const open = (path, mode = route.mode) => {
  choices = undefined;
  if (hashPart(path) === route.part && mode === route.mode) return load();
  go(route, { part: hashPart(path), mode });
};
const close = () => {
  const part = details?.part;
  picked++;
  choices = undefined;
  details = undefined;
  if (route?.view === "app" || route?.view === "screen") pinned = false;
  if (route.part) go(route, { part: undefined });
  else paint();
  // Return focus to the part entry when the panel stays open, or to the toolbar Inspect toggle when it collapses.
  if (panelVisible()) (document.getElementById(`inspect-part-${part}`) ?? $("inspector")).focus();
  else ($("bar-inspect") ?? $("inspector-skip"))?.focus();
};

// The number of the click that gets to act: a close, or a later click, drops one still reading its anatomy table.
let picked = 0;
const pick = async (target, renderer, mode) => {
  if (!shown) return;
  clicked = renderer;
  const number = ++picked;
  let anatomy;
  try { anatomy = await anatomyOf(renderer); }
  catch (error) {
    if (number !== picked) return;
    choices = undefined;
    details = { error: `Cannot read the ${renderer} frame's parts: ${error.message}` };
    return paint();
  }
  if (number !== picked) return;
  const found = partsAt(target, anatomy);
  if (!found.length) return;
  if (found.length === 1) { focusOnOpen = true; return open(found[0].path, mode); }
  choices = found;
  choicesMode = mode;
  paint();
  const first = $("inspector").querySelector(".choices button");
  first?.scrollIntoView({ block: "nearest" });
  first?.focus();
};

onFrameLoad((iframe, doc, renderer) => {
  docs.set(iframe, doc);
  mark();
  // The inspected frame drew again, after a build: show the values it draws now.
  if (shown && details && !details.error && details.frame === renderer) keeping(paint);
  // In the frames a click inspects, so a frame's own links and controls do not act.
  // The frame's own mode, read at the click: a column shows a frame per mode, and a pane's frame can change mode.
  doc.addEventListener("click", (event) => { if (!shown) return; event.preventDefault(); event.stopPropagation(); pick(event.target, renderer, iframe.dataset.mode); }, true);
  doc.addEventListener("keydown", (event) => {
    if (!shown) return;
    if (event.key === "Enter") { event.preventDefault(); pick(event.target, renderer, iframe.dataset.mode); }
    if (event.key === "Escape" && (route.part || choices)) close();
  }, true);
});

// Esc closes the inspector from anywhere on studio's page; the frames' own listener covers a focus inside a frame. In
// an edit field that holds a changed value, the first Esc puts the value back, and the next one closes.
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !shown || !(route.part || choices)) return;
  event.preventDefault();
  const field = event.target;
  if (field instanceof HTMLInputElement && field.closest("#inspector") && field.value !== field.defaultValue) { field.value = field.defaultValue; field.removeAttribute("aria-invalid"); return; }
  close();
});
// The frames outline the parts that use the role of the property being edited.
document.addEventListener("focusin", (event) => {
  const role = event.target.closest?.("#inspector .property")?.querySelector("dd.role")?.dataset.role;
  if (role && role !== activeRole) {
    activeRole = role;
    mark();
    $("inspect-legend")?.replaceWith(legend());
  }
});

// Who set a property's value, in the words studio's sources use: the theme's own file or an input it runs is the theme's name, a
// kit by its name, a base by its design system's name, and a value no role gives is the component's own default.
const ORIGIN = {
  theme: () => state.theme,
  kit: () => (state.kits.length === 1 ? state.kits[0] : "A kit your theme uses"),
  // A base's set is named for its mode, as `tartan.day`.
  base: (set) => layerName(set.split(".")[0], state.languages),
  input: () => state.theme,
  spec: () => "The component's default",
};
// A base's own source for a role, from its mapping table, in the same words.
const SOURCE = {
  published: (base) => `From ${layerName(base, state.languages)}`,
  derived: () => "Computed",
  judged: () => "Our pick",
  kept: (base) => `From ${layerName(base, state.languages)}`,
};

// A role's edit: what saving writes and the modes that read it, its field, Save, and Reset when the theme sets the role
// in that table. A colour takes a palette name, offered from the mode's palette, or a hex. A refused value stays in
// the field, marked invalid, with the reason below it.
const editor = (row) => {
  const mode = state.editor.modes.find((each) => each.name === details.mode);
  const own = mode?.set.roles[row.role];
  const id = `inspect-${row.property}`;
  const colour = row.type === "color";
  const key = `${details.path} ${details.mode} ${row.property}`;
  const last = reasons.get(key);
  // A refused value stays in the field, marked invalid; a refused Reset leaves the theme's value there.
  const typedBefore = last && last.value !== null;
  const invalid = typedBefore && last.outcome.kind === "refused";
  const field = make("input", { id, type: row.type === "number" ? "number" : "text", step: row.type === "number" ? "any" : undefined, list: colour ? `${id}-palette` : undefined,
    value: typedBefore ? String(last.value) : own ?? (colour ? row.value : "") ?? "", placeholder: colour ? undefined : row.value, spellcheck: "false",
    "aria-invalid": invalid ? "true" : undefined, "aria-describedby": `${id}-writes${last ? ` ${id}-reason` : ""}` });
  // The refused pair's own line leads: the one that names this part's tokens or the role.
  const first = (line) => line.startsWith(`comp.${details.path.split(".")[0]}.`) || line.startsWith(`${row.role} `);
  const reason = last ? refusal(`${id}-reason`, last.value ?? "Reset", last.outcome, first) : make("p", { class: "reason", role: "alert", id: `${id}-reason` });
  const send = async (value) => {
    const sent = { path: details.path, mode: details.mode };
    reasons.delete(key);
    // The refusal is kept and shown as soon as the answer is in, not after the page is read again.
    const record = (known) => {
      reasons.set(key, { value, outcome: known });
      if (details.path === sent.path && details.mode === sent.mode) keeping(paint);
    };
    const outcome = await edit(sent.mode, "roles", row.role, value, "See the field.", record);
    if (!outcome) return;
    reasons.set(key, { value, outcome });
    // The refresh after it may have drawn the form again, or another part or mode may show now.
    if (details.path !== sent.path || details.mode !== sent.mode) return;
    keeping(paint);
    // On a narrow screen the reason may sit below the fold.
    document.getElementById(`${id}-reason`)?.scrollIntoView({ block: "nearest" });
  };
  const typed = (given) => (row.type === "number" ? Number(given) : colour && HEX.test(given) ? given.toLowerCase() : given);
  const reach = reachOf("roles", row.role, details.mode);
  return make("form", { class: "edit", onsubmit: (event) => {
    event.preventDefault();
    const given = field.value.trim();
    if (!given) {
      reasons.delete(key);
      reason.replaceWith(make("p", { class: "reason", role: "alert", id: `${id}-reason`, text: "Type a value first." }));
      if ($("status").classList.contains("problem")) status("");
      return;
    }
    send(typed(given));
  } },
  make("p", { class: "writes", id: `${id}-writes`, text: `Saving sets ${row.role} in ${list(reach)}. ${row.uses === 1 ? "1 part uses" : `${row.uses} parts use`} this role.` }),
  make("label", { for: id, text: colour ? "A palette name or a hex" : row.type === "number" ? "A number" : "A length in px or rem" }),
  field,
  colour && make("datalist", { id: `${id}-palette` }, ...Object.keys(mode?.palette ?? {}).map((name) => make("option", { value: name }))),
  make("button", { type: "submit", id: `${id}-save`, text: "Save" }),
  own !== undefined && make("button", { type: "button", id: `${id}-reset`, text: "Reset", title: `Removes your value for ${row.role}, so the value it starts from returns.`, onclick: () => send(null) }),
  reason);
};

// The value the frame draws a role with: its custom property on the frame's root, which the renderer may set from
// more than the platform's resolution, as a platform's blend does. None when the frame sets no such property.
const drawnIn = (role) => {
  const doc = role && docOf(details.frame, details.mode);
  const value = doc?.documentElement && doc.defaultView.getComputedStyle(doc.documentElement).getPropertyValue(`--${role.replaceAll(".", "-")}`).trim();
  return value || undefined;
};

const property = (row) => {
  const drawn = drawnIn(row.role) ?? row.value;
  // The platform's own value, when the frame draws another.
  const own = row.value && drawn && row.value.toLowerCase() !== drawn.toLowerCase() ? row.value : undefined;
  return make("section", { class: "property", "data-property": row.property, "aria-labelledby": `inspect-${row.property}-heading` },
  make("h4", { id: `inspect-${row.property}-heading`, text: row.property }),
  make("dl", {},
    make("dt", { text: "Token" }), make("dd", {}, make("code", { text: row.token })),
    make("dt", { text: "Role" }), make("dd", { class: "role", "data-role": row.role }, row.role ? make("code", { text: row.role }) : "None: the component's default"),
    make("dt", { text: "Value" }), make("dd", { class: "value" }, drawn && HEX.test(drawn) && make("span", { class: "swatch", style: `background: ${drawn}`, "aria-hidden": "true" }), make("code", { text: drawn ?? "Not a single value" })),
    own && make("dd", { class: "platform-value" }, `${frameName(details.frame).replace(/^the /, "The ")} resolution's own value is `, make("code", { text: own }), ". The frame draws another."),
    make("dt", { text: "Set by" }), make("dd", { "data-origin": row.origin, text: ORIGIN[row.origin](row.set) }),
    // The frame's design system's own source for the role: published, derived, judged or kept.
    row.source && make("dt", { text: "Source" }),
    row.source && make("dd", { class: "source", "data-source": row.source.source, title: row.source.note },
      SOURCE[row.source.source](row.source.base), row.source.token && ", as ", row.source.token && make("code", { text: row.source.token }))),
  row.writes && editor(row));
};

// The part's contrast pair in words: the verdict the server gave from the exact ratio, the ratio as the build's
// messages round it, and the floor, or the theme's exception that lowers it.
const contrastText = (pair) => {
  const verdict = pair.passes === undefined ? "" : pair.passes ? "Passes: " : "Fails: ";
  const reads = pair.ratio === undefined ? "at no measurable ratio" : `${pair.ratio.toFixed(2)}:1`;
  const needs = !pair.floor ? "" : pair.exception && pair.ratio < pair.floor
    ? `. The role needs ${pair.floor}:1, and the theme's exception ${pair.exception.name} allows ${pair.exception.min}:1`
    : `, and needs ${pair.floor}:1`;
  return `${verdict}${pair.fg} on ${pair.bg} reads ${reads}${needs}.`;
};

// What the frames' outlines mean, for the role they outline now.
const legend = () => {
  const properties = details?.properties ?? [];
  const row = (activeRole && properties.find((each) => each.role === activeRole)) || properties.find((each) => each.writes);
  if (outlinesProblem) return make("p", { class: "legend", id: "inspect-legend", text: `Outlines unavailable: ${outlinesProblem}.` });
  return make("p", { class: "legend", id: "inspect-legend", text: row
    ? `In the frames, a solid outline marks this part, and a dashed one each other part that uses ${row.role}.`
    : "In the frames, a solid outline marks this part." });
};

const detailsOf = () => {
  if (details.error) return [make("p", { class: "reason", role: "alert", text: details.error })];
  const extra = [...Object.entries(details.variant).filter(([axis, value]) => components()[details.component].axes.find(([name]) => name === axis)[1][0] !== value).map(([, value]) => value), ...details.states];
  const pair = details.contrast;
  return [
    make("div", { class: "head" },
      make("h3", { id: "inspect-heading", tabindex: "-1", text: `${details.component} ${details.part}` }),
      make("button", { type: "button", class: "close", text: "Close", title: "Esc", onclick: close })),
    make("p", { class: "where", text: `${extra.length ? `${extra.join(", ")}. ` : ""}In ${frameName(details.frame)} frame, in the ${details.mode} mode.` }),
    pair && make("p", { class: "contrast", "data-ratio": pair.ratio, "data-passes": pair.passes === undefined ? undefined : String(pair.passes), text: contrastText(pair) }),
    legend(),
    ...details.properties.map(property),
  ];
};

const paint = () => {
  const aside = region("inspector", "side", { "aria-label": "Inspector", tabindex: "-1" });
  const visible = panelVisible();
  const changed = aside.hidden !== !visible;
  aside.hidden = !visible;
  const toggle = document.getElementById("bar-inspect");
  if (toggle) {
    toggle.hidden = !shown;
    toggle.setAttribute("aria-pressed", String(visible));
    toggle.textContent = visible ? "Inspecting" : "Inspect";
  }
  if (!visible) {
    mark();
    if (changed) requestAnimationFrame(() => refit());
    return;
  }
  const component = componentShown();
  const list = component && make("nav", { class: "parts", "aria-label": `Parts of ${component}` },
    make("h2", { text: `${component} parts` }),
    make("ul", {}, ...components()[component].parts.map((part) => make("li", {}, make("button", {
      type: "button", id: `inspect-part-${part}`, "data-part": part, "aria-pressed": String(Boolean(fullPath()) && partOf(fullPath()) === part), text: part,
      onclick: () => open(`${component}.${part}`),
    })))));
  const pickFrom = choices && make("section", { class: "choices", "aria-label": "Parts here" },
    make("p", { text: `This spot holds ${choices.length} parts. Pick one.` }),
    make("ul", {}, ...choices.map((each) => make("li", {}, make("button", { type: "button", id: `inspect-choice-${each.part}`, "data-part": each.part, text: each.part, onclick: () => { focusOnOpen = true; open(each.path, choicesMode); } })))));
  const body = details?.error || (details && details.path === fullPath()) ? detailsOf()
    : route.part ? []
      : [make("p", { class: "hint", text: frameShown() ? "Click a part in a frame, or pick one from the list." : NOTHING })];
  aside.replaceChildren(...[pickFrom, list, make("div", { class: "details", "aria-live": "polite" }, ...body)].filter(Boolean));
  mark();
  if (changed) requestAnimationFrame(() => refit());
};

window.addEventListener("studio-toggle-inspector", () => {
  if (!shown) return;
  const visible = panelVisible();
  if (visible && (route?.part || choices || details?.error)) {
    pinned = false;
    close();
    return;
  }
  pinned = !visible;
  paint();
});

// A skip link at the head of the views' column, so a keyboard reaches the inspector without passing every frame.
const skip = () => {
  const link = document.getElementById("inspector-skip") ?? $("views").insertAdjacentElement("afterbegin", make("button", {
    type: "button", id: "inspector-skip", class: "skip", text: "Skip to the inspector",
    onclick: () => {
      if (!panelVisible()) { pinned = true; paint(); }
      (document.querySelector("#inspector .parts button, #inspect-heading") ?? $("inspector")).focus();
    },
  }));
  link.hidden = !shown;
};

// Reads the part in the hash from the server, in the route's mode, and draws it; an answer to an older request is dropped.
const load = async () => {
  const path = fullPath();
  // Any request still out is for a part no longer asked for.
  const number = ++asked;
  if (!path) { details = route.part ? { error: `No part "${route.part}" here: a screen's part names its component, such as button.root.` } : undefined; return keeping(paint); }
  if (!frameShown()) { details = { error: NOTHING, path }; return keeping(paint); }
  let next;
  try {
    const response = await fetch(`/api/inspect?part=${encodeURIComponent(path)}&mode=${encodeURIComponent(route.mode)}&frame=${encodeURIComponent(frameShown() ?? "")}`);
    const body = await response.json();
    next = response.ok ? body : { error: body.error ?? `studio answered ${response.status}`, path };
  } catch (error) { next = { error: `Cannot read the part from studio (${error.message}).`, path }; }
  if (number !== asked) return;
  details = next;
  keeping(paint);
  if (focusOnOpen && details.path === path) {
    focusOnOpen = false;
    const heading = $("inspect-heading");
    heading?.scrollIntoView({ block: "nearest" });
    heading?.focus();
  }
};

/** Keeps the state; a redraw after a build reads the part again, so it shows the new build's values. */
export const draw = (next) => {
  state = next;
  // A build may change a screen's page, and its table with it.
  for (const frame of anatomies.keys()) if (isScreen(frame)) anatomies.delete(frame);
  // A fresh read of the theme settles an edit whose outcome was unknown; a refusal stays by its field.
  for (const [key, last] of reasons) if (last.outcome.kind === "unknown") reasons.delete(key);
  if (route && shown) load();
};

export const update = (next, page) => {
  const before = route;
  route = next;
  shown = page.view === "app" || page.view === "screen" || page.view === "component";
  if (before && before.view !== route.view) pinned = null;
  skip();
  if (!before || before.part !== route.part || before.cols !== route.cols || before.mode !== route.mode || before.name !== route.name || before.view !== route.view) {
    if (before && (before.name !== route.name || before.view !== route.view)) { choices = undefined; reasons.clear(); }
    activeRole = undefined;
    return load();
  }
  keeping(paint);
};
