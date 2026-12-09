// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Files page: a card for each of the project's outputs, in its group. A card names the output, says what it is
// for and whether its files are current, and lists them, each an app's with the platforms it runs on. Past the first
// few, the rest fold, and its font files fold together after them. It holds no controls.
import { make, region } from "/client/dom.js";

export const order = 6;
export const pages = () => [{ view: "files", place: "files", label: "Files" }];

const ID = "files";
const STATES = { current: "Current", stale: "Out of date", "not-built": "Not built" };
const SHOWN_FILES = 5;

let route;
let facts;
let version = 0;
let fetched = -1;

const root = () => region(ID, "main", { "aria-labelledby": "files-heading" });
const visible = () => route?.view === "files";

const file = ({ path, platforms }) => make("li", {},
  make("a", { href: `/file/${path.split("/").map(encodeURIComponent).join("/")}`, target: "_blank", rel: "noopener", text: path }),
  platforms?.length ? make("span", { class: "platforms", text: platforms.join(", ") }) : undefined);

const card = (output) => make("article", { class: "card", "data-output": output.name, "aria-labelledby": `card-${output.name}` },
  make("header", {}, make("h4", { id: `card-${output.name}`, text: output.title }), make("span", { class: "state", "data-state": output.state, text: STATES[output.state] })),
  output.summary ? make("p", { class: "summary", text: output.summary }) : undefined,
  ...files(output.files));

const list = (all) => make("ul", { class: "list" }, ...all.map(file));
const folded = (all, label) => (all.length ? make("details", {}, make("summary", { text: label }), list(all)) : undefined);
const counted = (count, noun) => `${count} ${noun}${count === 1 ? "" : "s"}`;

const files = (all) => {
  const [fonts, others] = [all.filter((each) => each.font), all.filter((each) => !each.font)];
  const [head, rest] = [others.slice(0, SHOWN_FILES), others.slice(SHOWN_FILES)];
  return [head.length ? list(head) : undefined, folded(rest, counted(rest.length, "more file")), folded(fonts, counted(fonts.length, "font file"))];
};

const show = () => {
  const here = root();
  const heading = make("h2", { id: "files-heading", text: "Files" });
  if (!facts) { here.replaceChildren(heading, make("p", { text: "Reading the files." })); return; }
  if (facts.error) { here.replaceChildren(heading, make("p", { class: "problem", role: "alert", text: facts.error })); return; }
  here.replaceChildren(heading, ...(facts.groups.length
    ? facts.groups.map((group) => make("section", { class: "group", "data-group": group.key, "aria-labelledby": `group-${group.key}` },
      make("h3", { id: `group-${group.key}`, text: group.title }),
      make("div", { class: "cards" }, ...group.outputs.map(card))))
    : [make("p", {}, "This project writes no files yet. Add what you build with, such as ", make("code", { text: "breacan add react-native" }), ".")]));
};

const load = async () => {
  if (!visible() || fetched === version) return;
  const asked = (fetched = version);
  try {
    const response = await fetch("/api/files");
    const answer = await response.json();
    if (asked !== version) return;
    if (!response.ok) throw new Error(answer.error);
    facts = answer;
  } catch (error) {
    if (asked !== version) return;
    console.error("studio: the files cannot be read", error);
    fetched = -1;
    facts = { error: "The files cannot be read from studio right now." };
  }
  show();
};

export const draw = () => {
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
