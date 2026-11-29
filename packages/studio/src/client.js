// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The studio page's client. It draws the mode switch, a frame per renderer and the editor from /api/state, pins each
// frame to the chosen mode, sends each edit to /api/edit, and reloads the frames when the server says the theme
// changed. It builds the DOM with createElement and textContent, so no theme value is read as markup.
const $ = (id) => document.getElementById(id);
const make = (tag, attributes = {}, ...children) => {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === undefined || value === false) continue;
    if (key === "text") element.textContent = value;
    else if (key.startsWith("on")) element.addEventListener(key.slice(2), value);
    else element.setAttribute(key, value === true ? "" : value);
  }
  element.append(...children.filter(Boolean));
  return element;
};
const HEX = /^#[0-9a-fA-F]{6}$/;

let state;
let mode;
const remember = (value) => { try { localStorage.setItem("studio-mode", value); } catch {} };
const recalled = () => { try { return localStorage.getItem("studio-mode"); } catch { return null; } };

const status = (message, problem = false) => {
  const line = $("status");
  line.textContent = message;
  line.classList.toggle("problem", problem);
};

// A frame of ours shows the chosen mode: its root's data-theme pins it. The dev frame is another origin, so it is left be.
const pin = (iframe) => {
  if (!iframe.dataset.renderer || state.modes.length < 2) return;
  try { iframe.contentDocument.documentElement.dataset.theme = mode; } catch {}
};
const pinAll = () => { for (const iframe of document.querySelectorAll("iframe[data-renderer]")) pin(iframe); };

// A redraw replaces the editor's controls, so it keeps what the person was doing: the focused control (by id, with
// its caret) and which role groups are open.
const keeping = (draw) => {
  const focused = document.activeElement?.id;
  const caret = typeof document.activeElement?.selectionStart === "number" ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : undefined;
  const open = new Map([...document.querySelectorAll("#editor details")].map((each) => [each.dataset.group, each.open]));
  draw(open);
  const again = focused && document.getElementById(focused);
  if (!again) return;
  again.focus();
  if (caret && typeof again.selectionStart === "number") again.setSelectionRange(...caret);
};

const drawModes = () => {
  const fieldset = $("modes");
  fieldset.replaceChildren(make("legend", { text: "Mode" }), ...state.modes.map((each) => make("label", {},
    make("input", { type: "radio", name: "mode", id: `mode-${each.name}`, value: each.name, checked: each.name === mode, onchange: () => { mode = each.name; remember(mode); pinAll(); keeping(drawEditor); } }),
    make("span", { text: `${each.name} (${each.scheme})` }))));
};

// One frame per renderer the project has, named by its output.
const drawFrames = () => {
  const frames = state.renderers.map((name) => make("figure", { class: "frame", "data-frame": name },
    make("figcaption", {}, make("strong", { text: name })),
    make("iframe", { src: `/frame/${encodeURIComponent(name)}/`, title: `The ${name} rendering`, "data-renderer": name, onload: (event) => pin(event.target) })));
  if (!frames.length) frames.push(make("p", { class: "none", text: "This project has no output with a renderer. Add one, such as breacan/web, to see the theme here." }));
  if (state.dev) frames.push(make("figure", { class: "frame frame--dev", "data-frame": "dev" },
    make("figcaption", {}, make("strong", { text: "Project" }), make("span", { text: state.dev })),
    make("iframe", { src: state.dev, title: "The project's own pages" })));
  $("frames").replaceChildren(...frames);
};
const reloadFrames = () => {
  for (const iframe of document.querySelectorAll("iframe[data-renderer]")) iframe.contentWindow.location.reload();
};

// How long an edit waits for its answer: well past a normal build, which takes a second or two.
const EDIT_TIMEOUT = 30_000;

// Every edit ends in a status: saved, refused with the server's reason, not sent, or unknown after the wait, so
// "Saving" never stays.
const edit = async (table, key, value) => {
  status(`Saving ${table}.${key}…`);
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
      status(`Studio did not answer ${table}.${key} within ${EDIT_TIMEOUT / 1000} s, so whether it was saved is unknown; the editor shows theme.toml as studio has it now.`, true);
      const shown = $("status").textContent;
      if (await refresh()) status(shown, true);
      return;
    }
    status(`Not saved: studio did not answer (${error.message}). Is breacan studio still running?`, true);
    return;
  } finally { clearTimeout(timer); }
  if (!response.ok) { status(body.error ?? `Not saved: studio answered ${response.status}`, true); await refresh(); return; }
  status(`Saved ${body.saved} and rebuilt`);
};

// A colour picker beside a hex field, kept in step; either one's change sends the edit.
const colourPair = (id, label, value, send) => {
  const picker = make("input", { type: "color", id, value: HEX.test(value ?? "") ? value : undefined, "aria-label": `${label} colour` });
  const text = make("input", { type: "text", id: `${id}-text`, value: value ?? "", size: 8, spellcheck: "false", "aria-label": `${label} hex`, pattern: "#[0-9a-fA-F]{6}" });
  picker.addEventListener("change", () => { text.value = picker.value; send(picker.value); });
  text.addEventListener("change", () => { if (HEX.test(text.value)) { picker.value = text.value; send(text.value.toLowerCase()); } else status(`${label}: a colour is a hex like #rrggbb`, true); });
  return [picker, text];
};

const paletteSection = (current) => {
  const rows = Object.entries(current.palette).map(([name, value]) => make("div", { class: "row", "data-palette": name },
    make("label", { for: `palette-${name}`, text: name }), ...colourPair(`palette-${name}`, name, value, (hex) => edit("palette", name, hex))));
  const name = make("input", { type: "text", id: "palette-new-name", placeholder: "name", "aria-label": "New colour's name", size: 10 });
  const [picker, text] = colourPair("palette-new", "New colour", undefined, () => {});
  const add = make("form", { class: "row add", onsubmit: (event) => {
    event.preventDefault();
    const hex = HEX.test(text.value) ? text.value : picker.value;
    if (!name.value) return status("A new colour needs a name", true);
    edit("palette", name.value, hex.toLowerCase());
  } }, name, picker, text, make("button", { type: "submit", text: "Add" }));
  return make("section", { "aria-labelledby": "palette-heading" }, make("h2", { id: "palette-heading", text: "Palette" }), ...rows, add);
};

// One role's control: a colour role picks a palette colour, a hex of its own or the base's value; a length or a
// number role takes a value, and an empty field gives it back to the base.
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
      make("option", { value: "", text: "From the base", selected: set === undefined }),
      ...Object.keys(current.palette).map((name) => make("option", { value: name, text: name, selected: set === name })),
      make("option", { value: "#", text: "A hex of its own", selected: custom }));
    const [picker, text] = colourPair(`${id}-hex`, role.path, custom ? set : resolved, (hex) => edit("roles", role.path, hex));
    picker.hidden = text.hidden = !custom;
    select.addEventListener("change", () => {
      if (select.value === "#") { picker.hidden = text.hidden = false; return; }
      edit("roles", role.path, select.value || null);
    });
    return make("div", { class: "row", "data-role": role.path }, swatch, label, select, picker, text);
  }
  const input = make("input", { id, "aria-label": role.path, type: role.type === "number" ? "number" : "text", step: "any", size: 8, value: set ?? "", placeholder: resolved ?? "" });
  input.addEventListener("change", () => edit("roles", role.path, input.value === "" ? null : role.type === "number" ? Number(input.value) : input.value));
  return make("div", { class: "row", "data-role": role.path }, make("span", { class: "swatch swatch--none", "aria-hidden": "true" }), label, input);
};

const rolesSection = (current, open) => {
  const groups = new Map();
  for (const role of state.roles) {
    const group = groupOf(role.path);
    (groups.get(group) ?? groups.set(group, []).get(group)).push(role);
  }
  return make("section", { "aria-labelledby": "roles-heading" }, make("h2", { id: "roles-heading", text: "Roles" }),
    ...[...groups].map(([group, roles], at) => make("details", { "data-group": group, open: open.get(group) ?? at < 3 }, make("summary", { text: group }), ...roles.map((role) => roleRow(role, current)))));
};

const drawEditor = (open = new Map()) => {
  const current = state.modes.find((each) => each.name === mode);
  const scope = state.ownModes ? (current === state.modes[0] ? "Edits go to the theme's own tables, which every mode starts from." : `Edits go to [modes.${mode}], which only this mode reads.`)
    : "theme.toml has no [modes], so an edit holds in every mode.";
  $("editor").replaceChildren(make("p", { class: "scope", text: scope }), paletteSection(current), rolesSection(current, open));
};

// Reads the theme's state and redraws the controls; false, with the reason in the status line, when it cannot.
const refresh = async () => {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    state = await response.json();
  } catch (error) {
    status(`Cannot read the theme from studio (${error.message}). Is breacan studio still running?`, true);
    return false;
  }
  const names = state.modes.map((each) => each.name);
  if (!names.includes(mode)) mode = names.includes(recalled()) ? recalled() : names[0];
  keeping((open) => { drawModes(); drawEditor(open); });
  if (state.problem) status(state.problem, true);
  return true;
};

if (await refresh()) drawFrames();
const events = new EventSource("/api/events");
events.addEventListener("reload", async () => { if (await refresh()) reloadFrames(); });
events.addEventListener("problem", (event) => {
  try { status(JSON.parse(event.data).message, true); } catch { status("studio reported a problem it could not describe", true); }
});
// The browser reconnects by itself; until it does, say the page is not live.
events.addEventListener("error", () => status("Lost the connection to studio; edits wait until it is back.", true));
events.addEventListener("open", () => { if ($("status").textContent.startsWith("Lost the connection")) status("Connected to studio again."); });
document.body.dataset.ready = "";
