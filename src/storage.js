// File handling inside Premiere (UXP): download folder, binary writes, credits log.
//
// Two folder modes, chosen in the panel and remembered on this computer:
//   "project" (default): an "imageFinder" folder next to the open .prproj file, created when needed.
//   "custom": a folder the user picked with "Save to…".
// When neither can be used (no saved project, no folder picked, folder gone), files go to the
// plugin's data folder and the reason is reported so the panel can show it.

const uxp = require("uxp");
const lfs = uxp.storage.localFileSystem;
const formats = uxp.storage.formats;

const TOKEN_KEY = "imageFinder.folderToken";
const MODE_KEY = "imageFinder.folderMode";
const PROJECT_SUBFOLDER = "imageFinder";
const CREDITS_JSON = "image-finder-credits.json";
const CREDITS_TXT = "CREDITS.txt";

// Supplied by index.js, because modules in src/ must not require each other.
let deps = {
  projectPath: async function () { return ""; },
  projectDir: function () { return null; },
  folderUrl: function (p) { return "file:" + p; }
};

let customFolder = null;
const opening = {};          // project directory -> Promise<Folder> while it is being opened
let creditsQueue = Promise.resolve();

function init(d) {
  Object.keys(d).forEach(function (k) { deps[k] = d[k]; });
}

function remember(key, value) {
  try { window.localStorage.setItem(key, value); } catch (e) { /* storage unavailable */ }
}
function recall(key) {
  try { return window.localStorage.getItem(key); } catch (e) { return null; }
}

function getMode() {
  return recall(MODE_KEY) === "custom" ? "custom" : "project";
}
function setMode(mode) {
  remember(MODE_KEY, mode === "custom" ? "custom" : "project");
}
function hasCustomFolder() {
  return !!recall(TOKEN_KEY);
}

async function childOrNull(folder, name) {
  try { return await folder.getEntry(name); } catch (e) { return null; }
}

let dataFolderPromise = null;
function dataFolder() {
  if (!dataFolderPromise) {
    const done = function () { dataFolderPromise = null; };
    dataFolderPromise = (async function () {
      const data = await lfs.getDataFolder();
      const existing = await childOrNull(data, "downloads");
      return existing || data.createFolder("downloads");
    })();
    dataFolderPromise.then(done, done);
  }
  return dataFolderPromise;
}

async function openCustomFolder() {
  if (customFolder) return customFolder;
  const token = recall(TOKEN_KEY);
  if (!token) throw new Error("No folder picked yet. Click \"Save to…\"");
  try {
    customFolder = await lfs.getEntryForPersistentToken(token);
  } catch (e) {
    throw new Error("The picked folder is no longer available. Click \"Save to…\" again");
  }
  return customFolder;
}

async function openProjectFolder() {
  const projectPath = await deps.projectPath();
  const dir = deps.projectDir(projectPath);
  if (!dir) throw new Error(projectPath === null ? "No project is open" : "Save the project first");
  // Looked up every time (not cached), so a folder the user deleted or moved while the panel
  // is open is made again. Calls that overlap share one lookup, so two downloads started
  // together do not both try to create the folder.
  if (!opening[dir]) {
    const done = function () { delete opening[dir]; };
    opening[dir] = openProjectSubfolder(dir);
    opening[dir].then(done, done);
  }
  return opening[dir];
}

async function openProjectSubfolder(dir) {
  let parent;
  try {
    parent = await lfs.getEntryWithUrl(deps.folderUrl(dir));
  } catch (e) {
    throw new Error("Cannot open the project folder " + dir);
  }
  let folder = await childOrNull(parent, PROJECT_SUBFOLDER);
  if (folder && !folder.isFolder) throw new Error(dir + "/" + PROJECT_SUBFOLDER + " exists but is not a folder");
  if (!folder) {
    try {
      folder = await parent.createFolder(PROJECT_SUBFOLDER);
    } catch (e) {
      throw new Error("Cannot create " + PROJECT_SUBFOLDER + " in " + dir);
    }
  }
  return folder;
}

// Where the next download goes. Resolves to { folder, mode, fallback, reason }.
// fallback is true when the chosen mode could not be used and the plugin data folder is used instead.
async function resolveFolder() {
  const mode = getMode();
  try {
    const folder = mode === "custom" ? await openCustomFolder() : await openProjectFolder();
    return { folder: folder, mode: mode, fallback: false, reason: "" };
  } catch (e) {
    return { folder: await dataFolder(), mode: mode, fallback: true, reason: (e && e.message) ? e.message : String(e) };
  }
}

// Show the system folder picker, remember the choice, and switch to custom mode.
async function pickFolder() {
  const folder = await lfs.getFolder();
  if (!folder) return null; // cancelled
  const token = await lfs.createPersistentToken(folder);
  remember(TOKEN_KEY, token);
  customFolder = folder;
  setMode("custom");
  return folder;
}

async function saveBinary(folder, name, arrayBuffer) {
  const file = await folder.createFile(name, { overwrite: true });
  await file.write(arrayBuffer, { format: formats.binary });
  return file.nativePath;
}

// Is the named file still in the folder?
async function hasFile(folder, name) {
  if (!folder || !name) return false;
  return !!(await childOrNull(folder, name));
}

// Drop the cached custom folder handle so the next use resolves it from its token again.
function forgetFolder() { customFolder = null; }

// Append one entry to the credits log and rewrite the readable CREDITS.txt next to the images.
function addCredit(folder, entry, renderText) {
  creditsQueue = creditsQueue.then(async function () {
    let list = [];
    const existing = await childOrNull(folder, CREDITS_JSON);
    if (existing) {
      try { list = JSON.parse(await existing.read()); } catch (e) { list = []; }
      if (!Array.isArray(list)) list = [];
    }
    list.push(entry);
    const jsonFile = await folder.createFile(CREDITS_JSON, { overwrite: true });
    await jsonFile.write(JSON.stringify(list, null, 2));
    const txtFile = await folder.createFile(CREDITS_TXT, { overwrite: true });
    await txtFile.write(renderText(list));
  }).catch(function (e) { console.error("Credits log failed:", e); });
  return creditsQueue;
}

module.exports = {
  init: init, resolveFolder: resolveFolder, pickFolder: pickFolder,
  getMode: getMode, setMode: setMode, hasCustomFolder: hasCustomFolder,
  saveBinary: saveBinary, addCredit: addCredit, hasFile: hasFile, forgetFolder: forgetFolder
};
