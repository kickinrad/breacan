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
 * What a column, a tab or a group is called for a platform: the platform's own name, or "Your theme" for what no platform
 * is applied to. A base is never called a platform.
 */
export const layerName = (platform) => (platform ? `${platform.charAt(0).toUpperCase()}${platform.slice(1)} platform` : "Your theme");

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
