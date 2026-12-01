// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Review page: every problem the check finds, each with the ways out it has. Fix sets the value its problem names,
// Edit says where to change it by hand, and Approve records a reason a person types, so an approval is always theirs. A
// pending approval, recorded with no reason yet, shows as pending until one is given. Any kind shows, the core's and each
// addon's check.
import { kindName, make, plain, region, status } from "/client/dom.js";

export const order = 16;
export const pages = () => [{ view: "review", place: "theme", label: "Review" }];

let refresh;
let visible = false;
let shown;

// A fix's key as the person knows it: the palette colour or the role, with no table in front.
const named = (key) => key.replace(/^(?:modes\.[^.]+\.)?(?:palette|roles)\./, "");

const send = async (body) => {
  const response = await fetch("/api/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
};

// What a way out did: the problem goes with the next draw, so the line is the status's; a refusal stays by its problem.
const act = (button, answer, body, done) => async (event) => {
  event?.preventDefault();
  const buttons = button.closest("li").querySelectorAll("button");
  for (const each of buttons) each.disabled = true;
  answer.textContent = "";
  try {
    await send(body);
    status(done);
    await refresh();
  } catch (error) {
    answer.textContent = error.message;
    for (const each of buttons) each.disabled = false;
  }
};

const editWay = (problem) => {
  if (problem.kind === "receipt") return make("a", { href: "#view=theme", text: "Rebuild on the Theme page" });
  if (problem.token && !problem.kind.includes("/")) return make("a", { href: `#${new URLSearchParams({ view: "roles", ...(problem.mode && { mode: problem.mode }) })}`, text: "Edit in Roles" });
  const file = problem.fix?.file ?? problem.approve?.file ?? problem.file;
  return make("span", { text: file ? `Edit ${file}` : "Edit by hand" });
};

const item = (problem, index) => {
  const answer = make("p", { class: "answer", role: "alert" });
  const { fix, approve } = problem;
  const fixButton = fix && make("button", { type: "button", class: "button", text: "Fix" });
  if (fixButton) fixButton.addEventListener("click", act(fixButton, answer, { fix: problem.id }, "Fixed."));
  const reason = approve && make("input", { type: "text", name: "reason", id: `review-reason-${index}`, required: true, autocomplete: "off", placeholder: "Why it is safe to keep", "aria-label": `Why ${problem.id} is safe to keep` });
  const approveButton = approve && make("button", { type: "submit", class: "button", text: "Approve" });
  const form = approve && make("form", { class: "approve" }, reason, approveButton);
  if (form) form.addEventListener("submit", act(approveButton, answer, { approve: approve.id, get reason() { return reason.value; } }, "Approved."));
  const others = approve ? approve.covers.length - 1 : 0;
  return make("li", { class: "problem", "data-id": problem.id, "data-kind": problem.kind },
    make("div", { class: "chips" },
      make("span", { class: "chip", text: kindName(problem.kind) }),
      problem.mode && make("span", { class: "chip", text: problem.mode }),
      approve?.state === "pending" && make("span", { class: "chip pending", text: "Pending" })),
    make("p", { class: "message", text: plain(problem.message) }),
    make("div", { class: "ways" },
      fix && make("div", { class: "way", "data-way": "fix" }, fixButton,
        make("span", { class: "hint", text: `Sets ${named(fix.key)} to ${fix.value}${fix.moves?.length ? `, and moves ${fix.moves.join(", ")}` : ""}` })),
      make("div", { class: "way", "data-way": "edit" }, editWay(problem)),
      approve && make("div", { class: "way", "data-way": "approve" }, form,
        make("span", { class: "hint", text: `${approve.state === "pending" ? "Recorded with no reason yet. " : ""}${others > 0 ? `Also clears ${others} more.` : ""}`.trim() }))),
    answer);
};

const drawList = (problems) => {
  const section = region("review", "main", { "aria-labelledby": "review-heading" });
  const signature = JSON.stringify(problems);
  if (signature === shown) return;
  shown = signature;
  section.replaceChildren(make("h2", { id: "review-heading", text: "Review" }),
    problems.length ? make("ul", { class: "problems" }, ...problems.map(item)) : make("p", { class: "none", text: "Nothing to review." }));
};

const load = async () => {
  try {
    const response = await fetch("/api/review");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    drawList((await response.json()).problems);
  } catch (error) { status(`Cannot read the problems from studio (${error.message}).`, true); }
};

export const draw = (state, again) => {
  refresh = again;
  const section = region("review", "main", { "aria-labelledby": "review-heading" });
  if (!section.childElementCount) section.replaceChildren(make("h2", { id: "review-heading", text: "Review" }));
  // The list is read again after each build, but only while the page shows, and redrawn only when it changed, so a reason
  // being typed stays.
  if (visible) load();
};

export const update = (route) => {
  visible = route.view === "review";
  region("review", "main").hidden = !visible;
  if (visible && shown === undefined) load();
};
