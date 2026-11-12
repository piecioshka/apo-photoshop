import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);
const appInfo = require("../../app/scripts/node/app-info.js");

const root = path.resolve(import.meta.dirname, "..", "..");
const HOME = "/Users/sample";
const BUNDLE = "/Applications/APO Photoshop.app";
const DATA_DIR = `${HOME}/Library/Application Support/apo-photoshop`;

describe("bundlePath", () => {
  it("finds the bundle that holds the packaged app files", () => {
    assert.equal(
      appInfo.bundlePath(`${BUNDLE}/Contents/Resources/app.nw`),
      BUNDLE,
    );
  });

  it("returns null for a run from sources", () => {
    assert.equal(appInfo.bundlePath("/work/apo-photoshop"), null);
  });
});

describe("dataDirOf", () => {
  it("drops the profile folder of NW.js", () => {
    assert.equal(appInfo.dataDirOf(`${DATA_DIR}/Default`), DATA_DIR);
  });

  it("keeps any other folder as it is", () => {
    assert.equal(appInfo.dataDirOf("/work/data"), "/work/data");
  });
});

describe("defaultDataDir", () => {
  it("is the Application Support folder named after the manifest", () => {
    assert.equal(appInfo.defaultDataDir(HOME, "apo-photoshop"), DATA_DIR);
  });
});

describe("formatBuild", () => {
  it("shows the commit with its date in local time", () => {
    const date = new Date(2026, 10, 9, 16, 5);
    assert.equal(
      appInfo.formatBuild({ commit: "b8c2f2c", date: date.toISOString() }),
      "b8c2f2c (2026-11-09 16:05)",
    );
  });

  it("shows the commit alone without a valid date", () => {
    assert.equal(
      appInfo.formatBuild({ commit: "b8c2f2c", date: null }),
      "b8c2f2c",
    );
    assert.equal(
      appInfo.formatBuild({ commit: "b8c2f2c", date: "nonsense" }),
      "b8c2f2c",
    );
  });

  it("returns null without build info", () => {
    assert.equal(appInfo.formatBuild(null), null);
  });
});

describe("displayPath", () => {
  it("shortens the home folder to a tilde", () => {
    assert.equal(
      appInfo.displayPath(DATA_DIR, HOME),
      "~/Library/Application Support/apo-photoshop",
    );
    assert.equal(appInfo.displayPath(HOME, HOME), "~");
  });

  it("keeps paths outside the home folder", () => {
    assert.equal(appInfo.displayPath(BUNDLE, HOME), BUNDLE);
    assert.equal(
      appInfo.displayPath("/Users/sample-other/file", HOME),
      "/Users/sample-other/file",
    );
  });
});

describe("uninstallTargets", () => {
  it("lists the bundle, the data folder, the preferences file and the caches", () => {
    const targets = appInfo.uninstallTargets({
      home: HOME,
      bundle: BUNDLE,
      dataDir: DATA_DIR,
      isolated: false,
    });
    assert.deepEqual(targets, [
      BUNDLE,
      DATA_DIR,
      `${HOME}/Library/Preferences/pl.piecioshka.apo-photoshop.plist`,
      `${HOME}/Library/Caches/apo-photoshop`,
      `${HOME}/Library/Caches/pl.piecioshka.apo-photoshop`,
      `${HOME}/Library/HTTPStorages/pl.piecioshka.apo-photoshop`,
      `${HOME}/Library/Saved Application State/pl.piecioshka.apo-photoshop.savedState`,
    ]);
  });

  it("never lists the system locations with an isolated data folder", () => {
    const targets = appInfo.uninstallTargets({
      home: HOME,
      bundle: BUNDLE,
      dataDir: "/work/data",
      isolated: true,
    });
    assert.deepEqual(targets, [BUNDLE, "/work/data"]);
  });
});

describe("appLocations", () => {
  it("hides the places that do not exist and the missing bundle", () => {
    const locations = appInfo.appLocations({
      home: HOME,
      bundle: null,
      dataDir: DATA_DIR,
      isolated: false,
      exists: (target) => target === DATA_DIR,
    });
    assert.deepEqual(locations, [
      {
        path: DATA_DIR,
        display: "~/Library/Application Support/apo-photoshop",
      },
    ]);
  });
});

describe("revealLocation", () => {
  const locations = [{ path: DATA_DIR, display: "~" }];

  it("shows a location from the list", () => {
    const shown = [];
    assert.equal(
      appInfo.revealLocation(DATA_DIR, locations, (target) =>
        shown.push(target),
      ),
      true,
    );
    assert.deepEqual(shown, [DATA_DIR]);
  });

  it("refuses any other path", () => {
    const shown = [];
    assert.throws(
      () =>
        appInfo.revealLocation("/etc/passwd", locations, (target) =>
          shown.push(target),
        ),
      TypeError,
    );
    assert.throws(
      () =>
        appInfo.revealLocation(undefined, locations, (target) =>
          shown.push(target),
        ),
      TypeError,
    );
    assert.deepEqual(shown, []);
  });
});

describe("trashLayout", () => {
  it("keeps paths relative to the home folder or to the disk root", () => {
    const folder = "/trash/APO Photoshop 2026-11-12";
    assert.deepEqual(appInfo.trashLayout([BUNDLE, DATA_DIR], HOME, folder), [
      {
        source: BUNDLE,
        destination: `${folder}/Applications/APO Photoshop.app`,
      },
      {
        source: DATA_DIR,
        destination: `${folder}/Library/Application Support/apo-photoshop`,
      },
    ]);
  });
});

describe("confirmNative", () => {
  const texts = {
    message: "Message",
    detail: "Detail",
    confirm: "Yes",
    cancel: "No",
  };

  it("passes the texts to osascript as arguments and makes Cancel the default", async () => {
    const calls = [];
    const confirmed = await appInfo.confirmNative(
      texts,
      (command, args, done) => {
        calls.push({ command, args });
        done(null);
      },
    );
    assert.equal(confirmed, true);
    assert.equal(calls[0].command, "/usr/bin/osascript");
    assert.deepEqual(calls[0].args.slice(2), [
      "Message",
      "Detail",
      "Yes",
      "No",
    ]);
    assert.match(calls[0].args[1], /default button 2 cancel button 2/);
  });

  it("resolves with false when the dialog is canceled", async () => {
    const confirmed = await appInfo.confirmNative(
      texts,
      (command, args, done) => done(new Error("User canceled")),
    );
    assert.equal(confirmed, false);
  });
});

describe("on disk", () => {
  let sandbox;
  let home;
  let bundle;
  let dataDir;
  let trashDir;

  const date = new Date(2026, 10, 12, 9, 30);

  function install() {
    rmSync(sandbox, { recursive: true, force: true });
    home = path.join(sandbox, "home");
    bundle = path.join(sandbox, "Applications", "APO Photoshop.app");
    dataDir = path.join(
      home,
      "Library",
      "Application Support",
      "apo-photoshop",
    );
    trashDir = path.join(home, ".Trash");
    for (const dir of [
      bundle,
      dataDir,
      trashDir,
      path.join(home, "Library", "Caches", "apo-photoshop"),
    ]) {
      mkdirSync(dir, { recursive: true });
    }
    mkdirSync(path.join(home, "Library", "Preferences"), { recursive: true });
    writeFileSync(
      path.join(
        home,
        "Library",
        "Preferences",
        "pl.piecioshka.apo-photoshop.plist",
      ),
      "plist",
    );
    writeFileSync(path.join(dataDir, "state.json"), "{}");
    // A neighbor that the uninstall must leave alone.
    mkdirSync(path.join(home, "Library", "Application Support", "other-app"), {
      recursive: true,
    });
  }

  async function uninstall(overrides = {}) {
    const cleaned = [];
    const folder = await appInfo.uninstall({
      platform: "darwin",
      home,
      bundle,
      dataDir,
      isolated: false,
      texts: {},
      confirm: () => true,
      date,
      trashDir,
      cleanup: (targets) => cleaned.push(...targets),
      ...overrides,
    });
    return { folder, cleaned };
  }

  before(() => {
    mkdirSync(path.join(root, "tmp"), { recursive: true });
    sandbox = mkdtempSync(path.join(root, "tmp", "app-info-test-"));
  });

  after(() => {
    rmSync(sandbox, { recursive: true, force: true });
  });

  it("moves every place to one dated folder in the Trash", async () => {
    install();
    const { folder, cleaned } = await uninstall();

    assert.equal(folder, path.join(trashDir, "APO Photoshop 2026-11-12"));
    assert.equal(existsSync(bundle), false);
    assert.equal(existsSync(dataDir), false);
    assert.equal(
      existsSync(path.join(home, "Library", "Caches", "apo-photoshop")),
      false,
    );
    assert.equal(
      existsSync(
        path.join(
          home,
          "Library",
          "Preferences",
          "pl.piecioshka.apo-photoshop.plist",
        ),
      ),
      false,
    );
    assert.equal(
      existsSync(
        path.join(
          folder,
          "Library",
          "Application Support",
          "apo-photoshop",
          "state.json",
        ),
      ),
      true,
    );
    assert.equal(
      existsSync(
        path.join(
          folder,
          "Library",
          "Preferences",
          "pl.piecioshka.apo-photoshop.plist",
        ),
      ),
      true,
    );
    assert.equal(
      existsSync(
        path.join(home, "Library", "Application Support", "other-app"),
      ),
      true,
    );
    // The cleanup after exit covers what Chromium may write again, never the bundle.
    assert.equal(cleaned.includes(bundle), false);
    assert.equal(cleaned.includes(dataDir), true);
  });

  it("picks a new folder when the dated one is already in the Trash", async () => {
    install();
    mkdirSync(path.join(trashDir, "APO Photoshop 2026-11-12"));
    const { folder } = await uninstall();
    assert.equal(folder, path.join(trashDir, "APO Photoshop 2026-11-12 2"));
  });

  it("does nothing when the user cancels", async () => {
    install();
    const { folder, cleaned } = await uninstall({ confirm: () => false });
    assert.equal(folder, null);
    assert.equal(existsSync(bundle), true);
    assert.equal(existsSync(dataDir), true);
    assert.deepEqual(cleaned, []);
  });

  it("refuses in a run from sources before asking", async () => {
    install();
    let asked = false;
    const confirm = () => {
      asked = true;
      return true;
    };
    await assert.rejects(uninstall({ bundle: null, confirm }), /packaged/);
    await assert.rejects(uninstall({ platform: "linux", confirm }), /packaged/);
    assert.equal(asked, false);
    assert.equal(existsSync(dataDir), true);
  });

  it("leaves the system locations alone with an isolated data folder", async () => {
    install();
    const isolatedData = path.join(sandbox, "isolated-data");
    mkdirSync(isolatedData);
    await uninstall({ dataDir: isolatedData, isolated: true });
    assert.equal(existsSync(isolatedData), false);
    assert.equal(existsSync(dataDir), true);
    assert.equal(
      existsSync(
        path.join(
          home,
          "Library",
          "Preferences",
          "pl.piecioshka.apo-photoshop.plist",
        ),
      ),
      true,
    );
  });

  it("reads the build from the file written before packaging", () => {
    install();
    writeFileSync(
      path.join(sandbox, appInfo.BUILD_INFO_FILE),
      JSON.stringify({ commit: "0bd0b23", date: "2026-11-12T16:31:00+01:00" }),
    );
    assert.deepEqual(appInfo.readBuildInfo(sandbox), {
      commit: "0bd0b23",
      date: "2026-11-12T16:31:00+01:00",
    });
    assert.equal(
      readFileSync(
        path.join(sandbox, appInfo.BUILD_INFO_FILE),
        "utf8",
      ).includes("0bd0b23"),
      true,
    );
  });

  it("asks git in a run from sources", () => {
    const info = appInfo.readBuildInfo(root);
    assert.match(info.commit, /^[0-9a-f]{7,}$/);
    assert.match(
      appInfo.formatBuild(info),
      /^[0-9a-f]{7,} \(\d{4}-\d{2}-\d{2} \d{2}:\d{2}\)$/,
    );
  });
});
