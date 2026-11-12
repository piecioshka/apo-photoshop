/*global require, process */

(function (root) {
    'use strict';

    var fs = require('fs');
    var os = require('os');
    var path = require('path');

    // NW.js changes the working directory to the app files after start.
    var appRoot = (root.nw && root.nw.__dirname) || process.cwd();
    var node = require(path.join(appRoot, 'app', 'scripts', 'node', 'app-info.js'));
    var manifest = root.nw.App.manifest;

    var home = os.homedir();
    var dataDir = node.dataDirOf(root.nw.App.dataPath);
    var isDarwin = process.platform === 'darwin';
    // A run from sources uses the bundle of NW.js itself, which is not the app's.
    var bundle = isDarwin ? node.bundlePath(appRoot) : null;
    // A data folder moved elsewhere (tests) must not touch the real install.
    var isolated = !isDarwin || dataDir !== node.defaultDataDir(home, manifest.name);

    var AppInfo = {
        appRoot: appRoot,

        version: manifest.version,

        // `0bd0b23 (2026-11-12 16:31)`, or null when the build is unknown.
        build: node.formatBuild(node.readBuildInfo(appRoot)),

        // Only the packaged macOS app can uninstall itself.
        canUninstall: bundle !== null,

        locations: function () {
            return node.appLocations({
                home: home,
                bundle: bundle,
                dataDir: dataDir,
                isolated: isolated,
                exists: fs.existsSync,
            });
        },

        showInFolder: function (target) {
            root.nw.Shell.showItemInFolder(target);
        },

        // Shows one of the app's locations in the file manager; any other path is refused.
        reveal: function (target) {
            return node.revealLocation(target, AppInfo.locations(), function (location) {
                AppInfo.showInFolder(location);
            });
        },

        // Asks for a confirmation, moves everything to the Trash and quits.
        // Resolves with false when the user canceled.
        uninstall: function (texts) {
            return node
                .uninstall({
                    platform: process.platform,
                    home: home,
                    bundle: bundle,
                    dataDir: dataDir,
                    isolated: isolated,
                    texts: texts,
                    confirm: node.confirmNative,
                    date: new Date(),
                })
                .then(function (folder) {
                    if (folder === null) {
                        return false;
                    }
                    root.nw.App.quit();
                    return true;
                });
        },
    };

    // Exports `AppInfo`.
    return (root.AppInfo = AppInfo);
})(this);
