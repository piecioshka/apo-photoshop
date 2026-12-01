// Starts the app headless and collects what the probe saw inside it.
//
// The "normal" flavor of NW.js ignores --remote-debugging-port, so there is
// no browser to drive from outside. Instead a copy of the manifest in `tmp/`
// injects e2e/probe.js into the page (`inject_js_end`); the probe checks the
// app from the inside, writes a JSON report and quits.

import { execFileSync, spawn } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import nwbuild from "nw-builder";

const NW_VERSION = "0.117.0";
const TIMEOUT_MS = 60_000;

export const root = path.resolve(import.meta.dirname, "..");
const workDir = path.join(root, "tmp", "e2e");
const stageDir = path.join(workDir, "stage");
const dataDir = path.join(workDir, "user-data");
const reportFile = path.join(workDir, "report.json");
const cacheDir = path.join(root, "cache");

const platform = { darwin: "osx", win32: "win", linux: "linux" }[
  process.platform
];
const runtimeDir = path.join(
  cacheDir,
  `nwjs-v${NW_VERSION}-${platform}-${process.arch}`,
);

async function ensureRuntime() {
  if (existsSync(runtimeDir)) {
    return;
  }
  // nw-builder 4.20 reads the app manifest even in "get" mode, but leaves
  // srcDir unset there, so without an explicit srcDir it throws on a cold cache.
  await nwbuild({
    mode: "get",
    srcDir: root,
    glob: false,
    version: NW_VERSION,
    flavor: "normal",
    platform,
    arch: process.arch,
    cacheDir,
    logLevel: "warn",
  });
}

/**
 * NW.js has no API to stay out of the Dock. On macOS the tests run a copy of
 * the runtime marked as a background-only app (`LSBackgroundOnly`): no Dock
 * icon, no menu bar, no window, no stolen focus. `LSUIElement` would do the
 * same, but Chromium takes an app with that key for one of its helpers and
 * no longer finds its own framework.
 */
function headlessMacRuntime() {
  const source = path.join(runtimeDir, "nwjs.app");
  // The bundle keeps its name: only its Info.plist differs.
  const copy = path.join(workDir, `runtime-${NW_VERSION}`, "nwjs.app");
  if (!existsSync(copy)) {
    mkdirSync(path.dirname(copy), { recursive: true });
    // -c clones the files on APFS, so the copy takes no extra disk space.
    execFileSync("cp", ["-cR", source, copy]);
    execFileSync("plutil", [
      "-insert",
      "LSBackgroundOnly",
      "-bool",
      "YES",
      path.join(copy, "Contents", "Info.plist"),
    ]);
  }
  return path.join(copy, "Contents", "MacOS", "nwjs");
}

function executable() {
  if (process.platform === "darwin") {
    return headlessMacRuntime();
  }
  return path.join(runtimeDir, process.platform === "win32" ? "nw.exe" : "nw");
}

/** A manifest copy with a hidden window and the probe, next to a link to the app files. */
function stage() {
  rmSync(stageDir, { recursive: true, force: true });
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(reportFile, { force: true });
  mkdirSync(stageDir, { recursive: true });
  symlinkSync(path.join(root, "app"), path.join(stageDir, "app"), "dir");
  cpSync(
    path.join(root, "e2e", "probe.js"),
    path.join(stageDir, "e2e-probe.js"),
  );
  const manifest = JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  );
  const { devDependencies, scripts, ...runtimeManifest } = manifest;
  runtimeManifest.window = { ...runtimeManifest.window, show: false };
  runtimeManifest.inject_js_end = "e2e-probe.js";
  writeFileSync(
    path.join(stageDir, "package.json"),
    JSON.stringify(runtimeManifest, null, 2),
  );
  return manifest;
}

function waitForReport(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("The app did not write its report in time"));
    }, TIMEOUT_MS);
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", () => {
      clearTimeout(timer);
      if (existsSync(reportFile)) {
        resolve(JSON.parse(readFileSync(reportFile, "utf8")));
      } else {
        reject(new Error("The app exited without a report"));
      }
    });
  });
}

/** Runs the app once, with an isolated data folder, and returns the probe's report. */
export async function runApp() {
  await ensureRuntime();
  const manifest = stage();
  const args = [`--user-data-dir=${dataDir}`];
  if (process.platform === "linux") {
    // CI runners do not allow the Chromium sandbox.
    args.push("--no-sandbox");
  }
  const child = spawn(executable(), [...args, stageDir], {
    stdio: "ignore",
    env: {
      ...process.env,
      APO_PHOTOSHOP_HEADLESS: "1",
      APO_PHOTOSHOP_E2E_REPORT: reportFile,
    },
  });
  const report = await waitForReport(child);
  return { report, manifest, dataDir };
}
