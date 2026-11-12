# Dla programistów 🛠️

## Wymagania

- Node.js z `.nvmrc`
- macOS do budowania paczek macOS (podpis robi `codesign`)

## Uruchomienie

```bash
git clone https://github.com/piecioshka/apo-photoshop.git
cd apo-photoshop
npm install
npm start
```

`npm start` pobiera NW.js 0.117 do `cache/` i uruchamia aplikację ze źródeł.

## Skrypty

| Komenda               | Co robi                                                         |
| --------------------- | --------------------------------------------------------------- |
| `npm start`           | Uruchamia aplikację ze źródeł w NW.js                           |
| `npm run build`       | Paczki na wszystkie systemy do `dist/`                          |
| `npm run build:mac`   | Oba cele macOS (`osx-arm64`, `osx-x64`)                         |
| `npm run build:win`   | Windows (`win-x64`)                                             |
| `npm run build:linux` | Linux (`linux-x64`)                                             |
| `npm test`            | Testy jednostkowe (Jasmine) w Chrome bez okna                   |
| `npm run test:node`   | Testy jednostkowe części Node (`node --test`)                   |
| `npm run e2e`         | Testy e2e: aplikacja w NW.js bez okna                           |
| `npm run ci`          | Wszystko, co uruchamia CI: format, testy jednostkowe i e2e      |
| `npm run format`      | Formatuje pliki Prettierem (`format:check` tylko sprawdza)      |
| `npm run install:app` | Buduje aplikację dla tego Maca i instaluje ją w `/Applications` |
| `npm run test:serve`  | Te same testy pod adresem z konsoli, do podglądu w przeglądarce |
| `npm run count`       | Liczba linii w `app/scripts/core`                               |

Wybrane cele: `npm run build -- osx-arm64 win-x64` (dostępne: `osx-arm64`, `osx-x64`, `win-x64`, `linux-x64`). Paczka macOS dostaje podpis ad hoc, bez niego macOS zgłasza, że aplikacja jest uszkodzona. Podpis robi `codesign`, więc paczkę macOS zbudujesz tylko na macOS. Paczki Windows i Linux budują się na macOS i na Linuksie.

## Struktura

| Ścieżka                        | Co zawiera                                                                                                     |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `app/index.html`               | Punkt wejścia aplikacji NW.js (`main` w `package.json`)                                                        |
| `app/scripts/core/operations/` | Operacje na obrazach: punktowe, sąsiedztwa, morfologiczne, wyrównanie histogramu, koloryzacja, algorytm żółwia |
| `app/scripts/core/windows/`    | Okna aplikacji i `WindowManager`                                                                               |
| `app/scripts/core/models/`     | Canvas, menu, operacje, tłumaczenia                                                                            |
| `app/scripts/core/file/`       | Otwieranie i zapisywanie obrazów                                                                               |
| `app/scripts/core/views/`      | Widok ustawień (`#settings`): Dane, Odinstaluj, O programie                                                    |
| `app/scripts/node/`            | Część Node (CommonJS): miejsca na dysku, informacja o buildzie, odinstalowanie                                 |
| `app/scripts/locale/`          | Słownik tłumaczeń (`pl_PL.js`)                                                                                 |
| `app/scripts/vendor/`          | Biblioteki dołączone do repo                                                                                   |
| `scripts/build.mjs`            | Budowanie paczek przez nw-builder                                                                              |
| `scripts/install-app.sh`       | Instalacja zbudowanej aplikacji w `/Applications`                                                              |
| `test/`                        | Testy Jasmine (`test/spec/`) i testy części Node (`test/node/`)                                                |
| `e2e/`                         | Testy e2e uruchamiające aplikację bez okna                                                                     |
| `pictures/`                    | Przykładowe obrazy i sekwencje                                                                                 |

## Testy

```bash
npm run ci
```

`npm run ci` sprawdza formatowanie i uruchamia trzy zestawy testów. To samo robi hook `pre-push` i workflow CI.

- `npm test`: testy Jasmine kodu przeglądarkowego w Chrome bez okna.
- `npm run test:node`: testy `app/scripts/node/app-info.js` na katalogu tymczasowym w `tmp/` (lista miejsc na dysku, skracanie ścieżek do `~`, przenoszenie do Kosza, odmowa poza zainstalowaną aplikacją).
- `npm run e2e`: uruchamia aplikację w NW.js i sprawdza ją od środka.

NW.js w wersji „normal” ignoruje `--remote-debugging-port`, więc testy e2e nie sterują aplikacją z zewnątrz. `e2e/helpers.mjs` składa w `tmp/e2e/stage/` kopię manifestu z ukrytym oknem (`"show": false`) i wpisem `inject_js_end`, który wstrzykuje do strony `e2e/probe.js`. Sonda sprawdza górny pasek, widok ustawień i odmowę pokazania obcej ścieżki, zapisuje raport JSON i zamyka aplikację, a `e2e/app.test.mjs` sprawdza raport. Dane aplikacji trafiają do `tmp/e2e/user-data` (`--user-data-dir`), nigdy do prawdziwego katalogu.

Na macOS testy uruchamiają kopię NW.js z `LSBackgroundOnly` w `Info.plist`, więc nie pojawia się ani okno, ani ikona w Docku. `LSUIElement` się do tego nie nadaje: Chromium bierze wtedy aplikację za proces pomocniczy i nie znajduje własnego frameworka. Na Linuksie testy potrzebują wyświetlacza (`xvfb-run -a npm run ci`).

## Ustawienia i build

Widok ustawień ma własną trasę `#settings` i trzy sekcje. Dane: lista miejsc, które aplikacja zostawia na dysku, z przyciskiem pokazującym je w Finderze (`nw.Shell.showItemInFolder`, tylko ścieżki z własnej listy). Odinstaluj: przenosi te miejsca do jednego folderu z datą w Koszu i zamyka aplikację; działa tylko w spakowanej aplikacji na macOS, a przy katalogu danych przeniesionym gdzie indziej (testy) nie rusza miejsc systemowych. O programie: wersja z `package.json` i build (skrót commita z datą).

Spakowana aplikacja czyta build z pliku `build-info.json`, który `scripts/build.mjs` zapisuje obok manifestu. Uruchomiona ze źródeł pyta o niego `git log -1`.

`npm run install:app` buduje samą aplikację dla architektury tego Maca (`node scripts/build.mjs <cel> --no-archive`, bez archiwów), zamyka działającą kopię, podmienia ją w `/Applications`, usuwa pliki builda z `tmp/` i otwiera aplikację.

## CI i wydania

Workflow `.github/workflows/ci.yml` uruchamia `npm run ci` przy każdym pushu i pull requeście.

`.github/workflows/release.yml` buduje paczki: macOS na `macos-latest` (`npm run build:mac`), Windows i Linux na `ubuntu-latest` (`npm run build:win`, `npm run build:linux`). Uruchomiony ręcznie z zakładki Actions tylko zapisuje paczki jako artefakty.

Wydanie:

```bash
npm version patch
git push --follow-tags
```

`npm version` podbija wersję w `package.json` i tworzy tag `vX.Y.Z`. Wypchnięty tag uruchamia workflow release: job `release` sprawdza, czy tag zgadza się z wersją w `package.json`, i publikuje paczki jako wydanie na GitHubie.

## Wykorzystywane narzędzia

### Silnik

- NW.js - https://nwjs.io/
- nw-builder - https://github.com/nwutils/nw-builder

### Obróbka obrazów

- Canvas - https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API

### Testy

- Jasmine - https://jasmine.github.io/
- jasmine-browser-runner - https://github.com/jasmine/jasmine-browser-runner
- node:test - https://nodejs.org/api/test.html

### Inne pomocne narzędzia

- Underscore.js - https://underscorejs.org/
- Underscore.assert.js - https://github.com/piecioshka/underscore.assert.js
- MoveMaster.js - https://github.com/piecioshka/move-master.js
- promise.js - https://github.com/stackp/promisejs

Wszystkie wykorzystywane narzędzia są darmowe.
