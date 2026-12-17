// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One panel draw, off studio's event loop: the server starts this worker for each draw, and ends it on a timeout. It
// loads the project from disk, as the CLI does, and answers with the panel's page and the files it read, or the reason
// it failed.
declare const self: Worker;

self.onmessage = async ({ data }: MessageEvent<{ root: string; field: "panel" | "screen"; name: string; mode?: string; addons?: string[] }>) => {
  try {
    // The core's own project loader, found beside its entry: the package's exports do not name it.
    const src = new URL("./", import.meta.resolve("breacan"));
    const { loadProject, partsOf } = await import(new URL("project.ts", src).href);
    const { drawRead } = await import(new URL("build.ts", src).href);
    const project = await loadProject(data.root, undefined, data.addons);
    const part = partsOf(project, "command").find((each: { name: string }) => each.name === "studio");
    if (!part) throw new Error("the project has no studio command");
    postMessage(await drawRead(project, data.field, data.name, data.mode));
  } catch (error) {
    postMessage({ error: error instanceof Error ? error.message : String(error) });
  }
};
