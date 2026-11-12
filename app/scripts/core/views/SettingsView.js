/*global process */

(function (root) {
    'use strict';

    // Aliases.
    var doc = root.document;

    var ROUTE = '#settings';
    var ROUTE_CLASS = 'route-settings';

    var SettingsView = {
        $view: null,

        init: function () {
            this.$view = doc.querySelector('.settings-view');

            // The version always carries the `v` prefix, here and in About.
            doc.querySelector('.app-version').innerText = 'v' + root.AppInfo.version;

            this.renderAbout();
            this.renderUninstall();

            root.addEventListener('hashchange', this.applyRoute);
            this.applyRoute();
        },

        isOpen: function () {
            return root.location.hash === ROUTE;
        },

        // The settings are a view with its own route, not a modal.
        applyRoute: function () {
            var open = SettingsView.isOpen();

            doc.body.classList.toggle(ROUTE_CLASS, open);
            SettingsView.$view.classList.toggle('hide', !open);

            if (open) {
                // The list changes between visits, e.g. after the first cache write.
                SettingsView.renderLocations();
            }
        },

        renderLocations: function () {
            var $list = this.$view.querySelector('.settings-locations');
            var label = root.Locale.get(
                process.platform === 'darwin' ? 'SETTINGS_SHOW_IN_FINDER' : 'SETTINGS_SHOW_IN_FOLDER',
            );

            $list.innerHTML = '';

            _.each(root.AppInfo.locations(), function (location) {
                var $row = doc.createElement('li');
                $row.classList.add('settings-location');

                var $path = doc.createElement('code');
                $path.classList.add('settings-location-path');
                $path.innerText = location.display;
                $path.title = location.display;
                $row.appendChild($path);

                var $button = doc.createElement('button');
                $button.type = 'button';
                $button.classList.add('settings-button');
                $button.classList.add('settings-location-reveal');
                $button.innerText = label;
                $button.addEventListener('click', function () {
                    root.AppInfo.reveal(location.path);
                });
                $row.appendChild($button);

                $list.appendChild($row);
            });
        },

        renderUninstall: function () {
            var $button = this.$view.querySelector('.settings-uninstall-button');
            var $note = this.$view.querySelector('.settings-uninstall-note');

            if (!root.AppInfo.canUninstall) {
                $button.disabled = true;
                $note.classList.remove('hide');
                return;
            }

            $button.addEventListener('click', function () {
                $button.disabled = true;

                root.AppInfo.uninstall({
                    message: root.Locale.get('SETTINGS_UNINSTALL_MESSAGE'),
                    detail: root.Locale.get('SETTINGS_UNINSTALL_DETAIL'),
                    confirm: root.Locale.get('SETTINGS_UNINSTALL_CONFIRM'),
                    cancel: root.Locale.get('MSG_CANCEL'),
                })
                    .catch(function (error) {
                        root.alert(root.Locale.get('SETTINGS_UNINSTALL_FAILED') + '\n' + error.message);
                    })
                    .then(function () {
                        $button.disabled = false;
                    });
            });
        },

        renderAbout: function () {
            this.$view.querySelector('.settings-version').innerText = 'v' + root.AppInfo.version;
            this.$view.querySelector('.settings-build').innerText =
                root.AppInfo.build || root.Locale.get('MSG_UNKNOWN');
        },
    };

    // Exports `SettingsView`.
    return (root.SettingsView = SettingsView);
})(this);
