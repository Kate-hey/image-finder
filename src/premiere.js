// Everything that talks to the Premiere project and timeline.

const ppro = require("premierepro");

const BIN_NAME = "Image Finder";

function run(project, undoLabel, buildAction) {
  let ok = false;
  let failure = null;
  project.lockedAccess(function () {
    ok = project.executeTransaction(function (compound) {
      try {
        compound.addAction(buildAction());
      } catch (e) {
        failure = e;
      }
    }, undoLabel);
  });
  if (failure) throw failure;
  return ok;
}

async function activeProject() {
  const project = await ppro.Project.getActiveProject();
  if (!project) throw new Error("Open a Premiere project first");
  return project;
}

async function findBin(root) {
  const items = await root.getItems();
  for (let i = 0; i < items.length; i++) {
    if (items[i].name !== BIN_NAME) continue;
    try {
      const folder = await ppro.FolderItem.cast(items[i]);
      if (folder) return folder;
    } catch (e) { /* not a bin */ }
  }
  return null;
}

// Returns the "Image Finder" bin, creating it when needed. Returns null if bins cannot be created.
async function ensureBin(project, root) {
  try {
    let bin = await findBin(root);
    if (bin) return bin;
    run(project, "Create Image Finder bin", function () {
      return root.createBinAction(BIN_NAME, false);
    });
    bin = await findBin(root);
    return bin;
  } catch (e) {
    console.warn("Could not create bin, importing to the current bin instead:", e);
    return null;
  }
}

async function findByName(folder, name) {
  if (!folder) return null;
  const items = await folder.getItems();
  for (let i = items.length - 1; i >= 0; i--) {
    if (items[i].name === name) return items[i];
  }
  return null;
}

// Import a file (once) and return its project item.
async function importFile(nativePath, name) {
  const project = await activeProject();
  const root = await project.getRootItem();
  const bin = await ensureBin(project, root);

  let item = (await findByName(bin, name)) || (await findByName(root, name));
  if (item) return { project: project, item: item };

  let target = null;
  if (bin) {
    try { target = await ppro.ProjectItem.cast(bin); } catch (e) { target = bin; }
  }
  if (!target) target = await project.getInsertionBin();

  const ok = await project.importFiles([nativePath], true, target, false);
  if (!ok) throw new Error("Premiere could not import " + name);

  item = (await findByName(bin, name)) || (await findByName(root, name));
  if (!item) {
    // Imported into some other bin (the current insertion bin). Try that as well.
    try {
      const ins = await ppro.FolderItem.cast(await project.getInsertionBin());
      item = await findByName(ins, name);
    } catch (e) { /* ignore */ }
  }
  if (!item) throw new Error("Imported " + name + " but could not find it in the project. Drag it from the Project panel instead.");
  return { project: project, item: item };
}

// Put the image on the timeline at the playhead.
// trackIndex is zero based (0 = V1). mode is "overwrite" or "insert".
async function placeAtPlayhead(nativePath, name, trackIndex, mode) {
  const found = await importFile(nativePath, name);
  const project = found.project;
  const sequence = await project.getActiveSequence();
  if (!sequence) throw new Error("Open a sequence in the timeline first");

  const time = await sequence.getPlayerPosition();
  const editor = ppro.SequenceEditor.getEditor(sequence);
  const trackCount = await sequence.getVideoTrackCount();
  let v = trackIndex;
  if (mode !== "insert" && v > trackCount - 1) v = Math.max(0, trackCount - 1);

  const ok = run(project, "Place image from Image Finder", function () {
    if (mode === "insert") return editor.createInsertProjectItemAction(found.item, time, v, 0, false);
    return editor.createOverwriteItemAction(found.item, time, v, 0);
  });
  if (!ok) throw new Error("Premiere rejected the edit");
  return { track: v, requestedTrack: trackIndex };
}

// Path of the open project file: null when no project is open, "" when it has never been saved.
async function projectPath() {
  let project = null;
  try { project = await ppro.Project.getActiveProject(); } catch (e) { return null; }
  if (!project) return null;
  return project.path || "";
}

module.exports = { importFile: importFile, placeAtPlayhead: placeAtPlayhead, projectPath: projectPath };
