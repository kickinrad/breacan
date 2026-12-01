// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What every view of the studio page draws with. The views build the DOM with createElement and textContent, so no
// theme value is read as markup.
export const $ = (id) => document.getElementById(id);

export const make = (tag, attributes = {}, ...children) => {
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

/**
 * What a column, a tab or a group is called for an adaptation: its design language's name from `languages` (the
 * state's), or "Your theme" for a frame that draws the theme as it is.
 */
export const layerName = (platform, languages = {}) => (platform ? languages[platform] ?? platform : "Your theme");

// A component's source, as a frame's section carries it (data-source, data-source-name, data-source-cite), in words.
const SOURCE = {
  published: (language, name) => `From ${language}${name ? ` · ${name}` : ""}`,
  derived: (language, name) => `Computed from ${language}${name ? ` · ${name}` : ""}`,
  kept: () => "Our pick",
  none: () => "Our pick",
};
/**
 * The badge that says where a frame's component comes from, such as "From Material 3 · Radio button", linked to its
 * spec when the section cites one; undefined when the section carries no source.
 */
export const sourceBadge = (section, language) => {
  const said = section && SOURCE[section.dataset.source];
  if (!said) return undefined;
  const text = said(language, section.dataset.sourceName);
  const cite = section.dataset.sourceCite;
  return cite
    ? make("a", { class: "badge", "data-source": section.dataset.source, href: cite, target: "_blank", rel: "noopener", text })
    : make("span", { class: "badge", "data-source": section.dataset.source, text });
};

/** The header's status line: what happened last, marked when it is a problem. */
export const status = (message, problem = false) => {
  const line = $("status");
  line.textContent = message;
  line.classList.toggle("problem", problem);
};

/**
 * A view's own element: a section in the views' column ("main"), or an aside beside it ("side"), made the first time
 * a view asks and kept after.
 */
export const region = (id, where, attributes = {}) => $(id) ?? $(where === "side" ? "side" : "views").appendChild(make(where === "side" ? "aside" : "section", { id, class: id, ...attributes }));
