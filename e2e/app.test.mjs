import assert from "node:assert/strict";
import path from "node:path";
import { before, describe, it } from "node:test";
import { root, runApp } from "./helpers.mjs";

describe("the app, headless", () => {
  let report;
  let manifest;
  let dataDir;

  before(async () => {
    ({ report, manifest, dataDir } = await runApp());
  });

  it("starts without errors", () => {
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.failedTemplates, []);
  });

  it("shows the version in a 40 px top bar", () => {
    const { topbar, settingsVisible } = report.workspace;
    assert.equal(topbar.height, 40);
    assert.equal(topbar.top, 0);
    assert.equal(topbar.version, `v${manifest.version}`);
    assert.match(topbar.version, /^v\d+\.\d+\.\d+/);
    assert.equal(topbar.versionVisible, true);
    assert.deepEqual(topbar.headings, ["APO Photoshop"]);
    assert.equal(settingsVisible, false);
  });

  it("puts the version right after the app name, on the left", () => {
    const { topbar } = report.workspace;
    assert.ok(topbar.versionGap >= 4, `gap ${topbar.versionGap}`);
    assert.ok(topbar.versionGap <= 12, `gap ${topbar.versionGap}`);
    assert.ok(topbar.nameLeft < 40, `name starts at ${topbar.nameLeft}`);
    assert.ok(
      topbar.versionRight < topbar.width / 2,
      `version ends at ${topbar.versionRight}`,
    );
  });

  it("centers everything in the top bar vertically", () => {
    for (const view of ["workspace", "settings", "back"]) {
      const { offsets } = report[view].topbar;
      // The app name, the version and the one visible link.
      assert.equal(offsets.length, 3, `${view}: ${JSON.stringify(offsets)}`);
      for (const { name, offset } of offsets) {
        assert.ok(
          offset <= 1,
          `${name} is ${offset} px off the middle of the top bar in ${view}`,
        );
      }
    }
  });

  it("keeps the same top bar in the settings and back in the workspace", () => {
    // The visible link differs between the views, so its offsets have their own test.
    const frame = ({ offsets, ...rest }) => rest;
    assert.deepEqual(
      frame(report.settings.topbar),
      frame(report.workspace.topbar),
    );
    assert.deepEqual(frame(report.back.topbar), frame(report.workspace.topbar));
    assert.equal(report.back.settingsVisible, false);
  });

  it("opens the settings as a view with Data, Uninstall and About", () => {
    assert.equal(report.settings.visible, true);
    assert.deepEqual(report.settings.title, ["Ustawienia"]);
    assert.deepEqual(report.settings.sections, [
      "Dane",
      "Odinstaluj",
      "O programie",
    ]);
  });

  it("shows the version and the build in About", () => {
    assert.equal(report.settings.version, `v${manifest.version}`);
    assert.match(report.settings.version, /^v\d+\.\d+\.\d+/);
    assert.match(
      report.settings.build,
      /^[0-9a-f]{7,} \(\d{4}-\d{2}-\d{2} \d{2}:\d{2}\)$/,
    );
  });

  it("lists only the isolated data folder, never the real install", () => {
    assert.deepEqual(
      report.locations.map((location) => location.path),
      [dataDir],
    );
    assert.equal(report.settings.locationPaths.length, 1);
    assert.equal(
      path.basename(report.settings.locationPaths[0]),
      path.basename(dataDir),
    );
    assert.equal(dataDir.startsWith(path.join(root, "tmp")), true);
  });

  it("reveals its own locations and refuses any other path", () => {
    assert.equal(report.revealUnknown, "TypeError");
    assert.equal(report.revealParent, "TypeError");
    assert.deepEqual(report.shown, [dataDir]);
    assert.equal(report.settings.revealLabels.length, 1);
  });

  it("refuses to uninstall a run from sources", () => {
    assert.equal(report.canUninstall, false);
    assert.equal(report.settings.uninstallLabel, "Odinstaluj…");
    assert.equal(report.settings.uninstallDisabled, true);
    assert.equal(report.settings.uninstallNoteVisible, true);
    assert.match(report.uninstall, /packaged/);
  });

  it("does not move between controls with Tab", () => {
    assert.equal(report.tabPrevented, true);
  });

  it("styles dropdowns with its own arrow", () => {
    assert.equal(report.select.appearance, "none");
    assert.equal(report.select.arrow, true);
    assert.equal(report.select.paddingRight, "28px");
  });

  it("uses the ellipsis character in labels", () => {
    assert.equal(report.waitingLabel, "Proszę czekać…");
  });
});
