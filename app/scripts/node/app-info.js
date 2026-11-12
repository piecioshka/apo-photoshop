// Node side of the settings view: where the app keeps its files, which build
// it is and how it removes itself. Plain CommonJS without NW.js APIs, so the
// unit tests can load it in Node.

'use strict';

const { execFile, execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const APP_NAME = 'APO Photoshop';
const BUNDLE_ID = 'pl.piecioshka.apo-photoshop';
const BUILD_INFO_FILE = 'build-info.json';

/**
 * The `.app` bundle that holds the app files, or null when the app runs from
 * sources. NW.js keeps a packaged app in `Contents/Resources/app.nw`.
 */
function bundlePath(appRoot) {
    const marker = '.app/Contents/Resources/';
    const index = `${appRoot}/`.indexOf(marker);
    return index === -1 ? null : appRoot.slice(0, index + '.app'.length);
}

/**
 * The folder NW.js writes to. `nw.App.dataPath` points at the `Default`
 * profile inside it.
 */
function dataDirOf(dataPath) {
    return path.basename(dataPath) === 'Default' ? path.dirname(dataPath) : dataPath;
}

/** The data folder NW.js picks on macOS when nothing overrides it. */
function defaultDataDir(home, manifestName) {
    return path.join(home, 'Library', 'Application Support', manifestName);
}

/**
 * Commit and commit date of the build. The packaged app reads the file
 * written by scripts/build.mjs, a run from sources asks git.
 */
function readBuildInfo(appRoot) {
    try {
        const info = JSON.parse(fs.readFileSync(path.join(appRoot, BUILD_INFO_FILE), 'utf8'));
        if (info && typeof info.commit === 'string') {
            return { commit: info.commit, date: typeof info.date === 'string' ? info.date : null };
        }
    } catch {
        // No build file, so this is a run from sources.
    }
    try {
        const [commit, date] = execFileSync('git', ['log', '-1', '--format=%h%n%cI'], {
            cwd: appRoot,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
        })
            .trim()
            .split('\n');
        return commit ? { commit, date: date ?? null } : null;
    } catch {
        return null;
    }
}

const pad = (n) => String(n).padStart(2, '0');

const isoDay = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** `b8c2f2c (2026-11-09 16:45)`, in local time; null without build info. */
function formatBuild(info) {
    if (!info) {
        return null;
    }
    const date = info.date ? new Date(info.date) : null;
    if (!date || Number.isNaN(date.getTime())) {
        return info.commit;
    }
    return `${info.commit} (${isoDay(date)} ${pad(date.getHours())}:${pad(date.getMinutes())})`;
}

/**
 * Everything the app leaves on disk, for the Uninstall action. With a data
 * folder moved elsewhere (tests) the system locations belong to the real
 * install and stay.
 */
function uninstallTargets({ home, bundle, dataDir, isolated }) {
    const targets = [bundle, dataDir];
    if (isolated) {
        return targets;
    }
    const library = path.join(home, 'Library');
    return [
        ...targets,
        path.join(library, 'Preferences', `${BUNDLE_ID}.plist`),
        path.join(library, 'Caches', path.basename(dataDir)),
        path.join(library, 'Caches', BUNDLE_ID),
        path.join(library, 'HTTPStorages', BUNDLE_ID),
        path.join(library, 'Saved Application State', `${BUNDLE_ID}.savedState`),
    ];
}

/** A path for people to read: inside the home folder it starts with `~`. */
function displayPath(target, home) {
    if (target === home) {
        return '~';
    }
    return target.startsWith(`${home}${path.sep}`) ? `~${target.slice(home.length)}` : target;
}

/**
 * The places on disk that hold files of the app right now: the same list the
 * Uninstall action moves to the Trash, without the ones that do not exist.
 */
function appLocations({ home, bundle, dataDir, isolated, exists }) {
    return uninstallTargets({ home, bundle, dataDir, isolated })
        .filter((target) => target !== null && exists(target))
        .map((target) => ({ path: target, display: displayPath(target, home) }));
}

/** Shows one of the app's locations in the file manager; any other path is refused. */
function revealLocation(target, locations, show) {
    if (!locations.some((location) => location.path === target)) {
        throw new TypeError('unknown location');
    }
    show(target);
    return true;
}

/** The single dated folder the Uninstall action leaves in the Trash, e.g. `APO Photoshop 2026-11-12`. */
function trashFolderName(date) {
    return `${APP_NAME} ${isoDay(date)}`;
}

/**
 * Where each target goes inside the trash folder. Paths keep their place
 * relative to the home folder (or to the disk root outside it), so
 * `Application Support/apo-photoshop` and `Caches/apo-photoshop` do not collide.
 */
function trashLayout(targets, home, folder) {
    return targets.map((source) => {
        const fromHome = path.relative(home, source);
        const relative = fromHome.startsWith('..') || path.isAbsolute(fromHome) ? path.relative('/', source) : fromHome;
        return { source, destination: path.join(folder, relative) };
    });
}

/** A folder in the Trash that does not exist yet: the dated name, then `name 2`, `name 3` and so on. */
function freeTrashFolder(trashDir, date) {
    const name = trashFolderName(date);
    let folder = path.join(trashDir, name);
    for (let n = 2; fs.existsSync(folder); n++) {
        folder = path.join(trashDir, `${name} ${n}`);
    }
    return folder;
}

function moveInto(source, destination) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    try {
        fs.renameSync(source, destination);
    } catch (error) {
        if (error.code !== 'EXDEV') {
            throw error;
        }
        // Another volume: a rename cannot cross it, so copy and remove.
        fs.cpSync(source, destination, { recursive: true, verbatimSymlinks: true });
        fs.rmSync(source, { recursive: true, force: true });
    }
}

/**
 * Moves the targets to the Trash, gathered in one dated folder, so the Trash
 * shows a single item. Returns that folder.
 */
function trashTogether({ targets, home, trashDir, date }) {
    const folder = freeTrashFolder(trashDir, date);
    for (const { source, destination } of trashLayout(targets, home, folder)) {
        moveInto(source, destination);
    }
    return folder;
}

/**
 * Chromium writes into the data folder once more while quitting. A detached
 * shell removes what reappears there after the app exits.
 */
function removeAfterExit(targets, delaySeconds = 3) {
    const script = 'sleep "$0"; for target in "$@"; do rm -rf -- "$target"; done';
    const child = spawn('/bin/sh', ['-c', script, String(delaySeconds), ...targets], {
        detached: true,
        stdio: 'ignore',
    });
    child.unref();
}

/**
 * Asks for a confirmation in a native macOS dialog with Cancel as the default
 * button. Resolves with true only when the confirm button was clicked.
 */
function confirmNative({ message, detail, confirm, cancel }, run = execFile) {
    const script = [
        'on run argv',
        'set body to (item 1 of argv) & return & return & (item 2 of argv)',
        'set labels to {item 3 of argv, item 4 of argv}',
        'display dialog body buttons labels default button 2 cancel button 2 with icon caution',
        'end run',
    ].join('\n');
    return new Promise((resolve) => {
        // osascript exits with an error when the dialog is canceled.
        run('/usr/bin/osascript', ['-e', script, message, detail, confirm, cancel], (error) => resolve(!error));
    });
}

/**
 * Moves the app with its data, settings and caches to the Trash. Only the
 * packaged macOS app can do it; a run from sources refuses before asking.
 * Resolves with the trash folder, or with null when the user canceled.
 */
async function uninstall({ platform, home, bundle, dataDir, isolated, texts, confirm, date, trashDir, cleanup }) {
    if (platform !== 'darwin' || !bundle) {
        throw new Error('Only the packaged macOS app can uninstall itself');
    }
    if (!(await confirm(texts))) {
        return null;
    }
    const targets = uninstallTargets({ home, bundle, dataDir, isolated }).filter((target) => fs.existsSync(target));
    const folder = trashTogether({ targets, home, trashDir: trashDir ?? path.join(home, '.Trash'), date });
    (cleanup ?? removeAfterExit)(targets.filter((target) => target !== bundle));
    return folder;
}

module.exports = {
    APP_NAME,
    BUNDLE_ID,
    BUILD_INFO_FILE,
    bundlePath,
    dataDirOf,
    defaultDataDir,
    readBuildInfo,
    formatBuild,
    uninstallTargets,
    displayPath,
    appLocations,
    revealLocation,
    trashFolderName,
    trashLayout,
    trashTogether,
    removeAfterExit,
    confirmNative,
    uninstall,
};
