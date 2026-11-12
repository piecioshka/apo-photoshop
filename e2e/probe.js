// Injected into the app by e2e/helpers.mjs. Looks at the running app from the
// inside, writes what it saw to the report file and quits.

/*global require, process, nw, _ */

(function (root) {
  "use strict";

  var fs = require("fs");
  var doc = root.document;
  var reportFile = process.env.APO_PHOTOSHOP_E2E_REPORT;

  if (!reportFile) {
    return;
  }

  function texts(selector) {
    return Array.prototype.map.call(
      doc.querySelectorAll(selector),
      function (node) {
        return node.innerText.trim();
      },
    );
  }

  function isVisible(selector) {
    var node = doc.querySelector(selector);
    return (
      node !== null &&
      root.getComputedStyle(node).display !== "none" &&
      node.getClientRects().length > 0
    );
  }

  function topbar() {
    var rect = doc.querySelector(".topbar").getBoundingClientRect();
    var name = doc
      .querySelector(".topbar .topbar-logo")
      .getBoundingClientRect();
    var version = doc
      .querySelector(".topbar .app-version")
      .getBoundingClientRect();
    return {
      height: rect.height,
      top: rect.top,
      width: rect.width,
      nameLeft: name.left,
      versionGap: version.left - name.right,
      versionRight: version.right,
      version: doc.querySelector(".topbar .app-version").innerText,
      versionVisible: isVisible(".topbar .app-version"),
      headings: texts("h1"),
      offsets: middleOffsets(rect),
    };
  }

  // How far the vertical center of each visible element is from the bar's middle line.
  function middleOffsets(bar) {
    var middle = bar.top + bar.height / 2;
    var selector = ".topbar h1, .topbar .app-version, .topbar-actions > *";
    return Array.prototype.map
      .call(doc.querySelectorAll(selector), function (element) {
        return { element: element, box: element.getBoundingClientRect() };
      })
      .filter(function (item) {
        return item.box.width > 0 && item.box.height > 0;
      })
      .map(function (item) {
        return {
          name: item.element.className || item.element.tagName,
          offset: Math.abs(item.box.top + item.box.height / 2 - middle),
        };
      });
  }

  function thrownBy(callback) {
    try {
      callback();
      return null;
    } catch (error) {
      return error.name;
    }
  }

  function tabIsPrevented() {
    var event = new root.KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    doc.body.dispatchEvent(event);
    return event.defaultPrevented;
  }

  // Every template must still compile; the two tables also render.
  function templates() {
    var failed = [];
    Array.prototype.forEach.call(
      doc.querySelectorAll('script[type="text/html"]'),
      function (node) {
        try {
          var render = _.template(node.innerHTML);
          if (node.id === "template-lut-static") {
            render({ original: [1, 2], current: [3, 4] });
          } else if (node.id === "template-uop-static") {
            render({ pixels: [1, 2] });
          }
        } catch (error) {
          failed.push(node.id + ": " + error.message);
        }
      },
    );
    return failed;
  }

  function selectStyle() {
    var holder = doc.createElement("div");
    holder.innerHTML = doc.querySelector("#template-sharpen-tool").innerHTML;
    doc.body.appendChild(holder);
    var style = root.getComputedStyle(holder.querySelector("select"));
    var result = {
      appearance: style.appearance,
      arrow: style.backgroundImage.indexOf("svg") !== -1,
      paddingRight: style.paddingRight,
    };
    doc.body.removeChild(holder);
    return result;
  }

  function collect() {
    var report = { errors: [] };
    var shown = [];

    report.workspace = {
      topbar: topbar(),
      settingsVisible: isVisible(".settings-view"),
    };
    report.tabPrevented = tabIsPrevented();
    report.failedTemplates = templates();
    report.select = selectStyle();
    report.waitingLabel = root.Locale.get("MSG_WAITING");

    root.location.hash = "#settings";

    return new Promise(function (resolve) {
      setTimeout(resolve, 100);
    })
      .then(function () {
        report.settings = {
          topbar: topbar(),
          visible: isVisible(".settings-view"),
          title: texts(".settings-view h2"),
          sections: texts(".settings-view h3"),
          uninstallLabel: doc
            .querySelector(".settings-uninstall-button")
            .innerText.trim(),
          uninstallDisabled: doc.querySelector(".settings-uninstall-button")
            .disabled,
          uninstallNoteVisible: isVisible(".settings-uninstall-note"),
          version: doc.querySelector(".settings-version").innerText,
          build: doc.querySelector(".settings-build").innerText,
          locationPaths: texts(".settings-location-path"),
          revealLabels: texts(".settings-location-reveal"),
        };

        // The file manager must never open during the tests.
        root.AppInfo.showInFolder = function (target) {
          shown.push(target);
        };
        report.locations = root.AppInfo.locations();
        report.revealUnknown = thrownBy(function () {
          root.AppInfo.reveal("/etc/passwd");
        });
        report.revealParent = thrownBy(function () {
          root.AppInfo.reveal(
            require("path").dirname(report.locations[0].path),
          );
        });
        doc.querySelector(".settings-location-reveal").click();
        report.shown = shown;

        report.canUninstall = root.AppInfo.canUninstall;
        if (report.canUninstall) {
          // Never start a real uninstall from a test.
          return "skipped";
        }
        return root.AppInfo.uninstall({
          message: "m",
          detail: "d",
          confirm: "c",
          cancel: "x",
        }).then(
          function () {
            return "resolved";
          },
          function (error) {
            return error.message;
          },
        );
      })
      .then(function (uninstall) {
        report.uninstall = uninstall;
        root.location.hash = "";
        return new Promise(function (resolve) {
          setTimeout(resolve, 100);
        });
      })
      .then(function () {
        report.back = {
          topbar: topbar(),
          settingsVisible: isVisible(".settings-view"),
        };
        return report;
      });
  }

  function finish(report) {
    fs.writeFileSync(reportFile, JSON.stringify(report, null, 2));
    nw.App.quit();
  }

  root.addEventListener("error", function (event) {
    finish({ errors: ["Uncaught: " + event.message] });
  });

  root.addEventListener("load", function () {
    // Let the app finish its own `load` handler first.
    setTimeout(function () {
      collect().then(finish, function (error) {
        finish({ errors: [String((error && error.stack) || error)] });
      });
    }, 300);
  });
})(this);
