# Nexora Browser

Ein Browser im Nexora-Stil (dunkles CRT-Terminal, Neon-Orange, VT323 + JetBrains Mono) auf Chromium-Basis: als Desktop-App (Electron) und als Android-App (WebView).
Die Oberfläche ist an [nexora-neon-chi.vercel.app](https://nexora-neon-chi.vercel.app/) angelehnt.
Der Werbeblocker nutzt die offenen Filterlisten von Brave.

## Starten

```sh
npm install
npm start
```

Beim ersten Start lädt Electron die passende Laufzeit (falls noch nicht da) und der Werbeblocker lädt die Filterlisten herunter.
Das Projekt wurde von der Freebuff-Vorlage **Blank website** gestartet und zu einer Electron-App umgebaut.

## Was drin ist

- **Echte Webseiten** über Chromium (Electron 45, `WebContentsView` pro Tab).
- **Tabs** oben in der Titelleiste: öffnen, wechseln, schließen, Favicon, Ladebalken.
- **Adressleiste** mit Zurück, Vorwärts, Neu laden und Suche über Brave Search, wenn die Eingabe keine URL ist.
- **Seitenleiste** links mit vier Bereichen:
  - **Tabs** – alle offenen Tabs.
  - **Favoriten** – gespeicherte Seiten, bearbeitbar.
  - **Dateien (Nexora Dateien)** – lokaler Ordner `Nexora Dateien` im App-Datenverzeichnis. Dateien hinzufügen, öffnen, im Explorer zeigen, in den Papierkorb verschieben. Dazu die Downloads der Sitzung.
  - **Optionen** – CRT-Scanlines an/aus, sechs Akzentfarben, Standardbrowser (Windows), Systeminfo.
- **Startseite** (Neuer Tab) im Nexora-Look: Startkonsole, großer NEXORA-Schriftzug, Suche, Schnellzugriff auf Favoriten, Tastenhinweise, Laufschrift.
- **Schutzschild** (Werbeblocker) mit Zähler pro Tab und Popup mit Quellen.
- **Eigene Fehlerseite** im Nexora-Stil, wenn eine Seite nicht erreichbar ist (`src/error.html`, lokal, ohne Inline-Skripte).
- **Kontextmenü** auf Webseiten (Kopieren, Einfügen, Link in neuem Tab öffnen, Link kopieren).

## Windows-Release bauen

```sh
npm install
npm run dist:win
```

Die Dateien liegen danach in `dist/`:

- `Nexora-Browser-Setup-<Version>.exe` – Installationsassistent mit Lizenzseite (MIT), Benutzer- und Ordnerauswahl, Verknüpfungen für Desktop und Startmenü sowie Deinstallation über „Apps & Features“
- `Nexora-Browser-<Version>-portable.exe` – portable Variante ohne Installation
- `win-unpacked\Nexora Browser.exe` – entpackte App

Für Version 1.0.2 heißen die Dateien `Nexora-Browser-Setup-1.0.2.exe` und `Nexora-Browser-1.0.2-portable.exe`.

Die Builds sind nicht signiert (kein Code-Signing-Zertifikat).
Windows SmartScreen kann beim ersten Start warnen: „Weitere Informationen“ → „Trotzdem ausführen“.
Das aktuelle Windows-Release liegt unter https://github.com/Nexora670/nexora-browser/releases/tag/v1.0.2.
Alle Releases liegen unter https://github.com/Nexora670/nexora-browser/releases.

## Standardbrowser unter Windows

Nexora Browser trägt sich beim Start und über den Installer als Browser-Kandidat für `http` und `https` ein (ohne Dateizuordnungen zu ändern).
Windows 10 und 11 erlauben keinen stillen Wechsel des Standardbrowsers.
Deshalb öffnet **Optionen → Standardbrowser → Festlegen** die Windows-Einstellungen für Standard-Apps; dort **Nexora Browser** als Standardbrowser auswählen.
Ist Nexora schon Standardbrowser, zeigt das Feld **AKTIV**.
Die installierte Version nutzt je nach Installation (nur dieser Benutzer oder alle Benutzer) `HKCU` oder `HKLM`; die portable Version trägt sich unter `HKCU` ein.
Beim Deinstallieren werden die Einträge wieder entfernt; eine portable Kopie trägt sich bei ihrem nächsten Start erneut ein.
Wird Nexora für alle Benutzer installiert, löscht der Installer alte `HKCU`-Einträge, damit keine portable Kopie dazwischenfunkt.
Links aus anderen Programmen öffnen sich in Nexora als neue Tabs; läuft Nexora schon, wird das Fenster in den Vordergrund geholt.

## Android-App

Die Android-App ist ein eigener WebView-Browser mit Nexora-Startseite, Tabs, Adressleiste und Werbeblocker.
Der Werbeblocker nutzt eine eingebaute Domain-Liste aus Brave Specific, Brave Social, EasyList und EasyPrivacy.
Die Liste funktioniert offline und blockiert Werbe- und Tracker-Domains von anderen Seiten; die besuchte Seite selbst bleibt erlaubt.

Voraussetzungen: JDK 17 und Android SDK mit Platform 36. Gradle installiert passende Build-Tools automatisch.

```sh
cd android
./gradlew assembleRelease
```

Die APK liegt danach in `android/app/build/outputs/apk/release/`:
`app-release.apk` mit Signatur, sonst `app-release-unsigned.apk`.
Für eine signierte APK diese Umgebungsvariablen setzen:

- `NEXORA_KEYSTORE` – Pfad zur Keystore-Datei
- `NEXORA_KEYSTORE_PASSWORD` – Passwort des Keystores
- `NEXORA_KEY_ALIAS` – Schlüsselname (Standard: `nexora`)
- `NEXORA_KEY_PASSWORD` – Passwort des Schlüssels

Ohne diese Variablen baut Gradle eine unsignierte APK.

Keystore einmalig erzeugen (Beispiel):

```sh
mkdir -p "$HOME/.nexora-android"
keytool -genkeypair -v -keystore "$HOME/.nexora-android/nexora-release.keystore" \
  -alias nexora -keyalg RSA -keysize 2048 -validity 10000
```

Keystore und Passwörter sicher aufbewahren. Updates müssen mit demselben Schlüssel signiert werden.
Die fertige APK liegt unter https://github.com/Nexora670/nexora-browser/releases/tag/v1.0.1-android.

### Android-Grenzen

- Favoriten, Einstellungen und Downloads fehlen noch.
- Die App nutzt die System-WebView. Ein aktuelles Android-System-WebView wird empfohlen.
- Der Werbeblocker arbeitet auf Domain-Ebene, nicht mit den vollen Filterregeln des Desktop-Browsers.
- Die APK ist nicht im Play Store. Die Installation erfolgt über „Unbekannte Quellen“.

## Tastenkürzel

| Kürzel | Aktion |
| --- | --- |
| `Strg+T` | Neuer Tab |
| `Strg+Shift+T` | Geschlossenen Tab wieder öffnen |
| `Strg+W` | Tab schließen |
| `Strg+L` | Adressleiste fokussieren |
| `Strg+R` / `F5` | Neu laden |
| `Alt+←` / `Alt+→` | Zurück / Vorwärts |
| `Strg+Tab` / `Strg+Shift+Tab` | Nächster / vorheriger Tab |
| `Strg+1` … `Strg+9` | Tab an Position (9 = letzter Tab) |
| `F12` | Entwicklerwerkzeuge der Seite |

## Werbeblocker und Brave

Der Browser baut nicht den Brave-Quellcode. Stattdessen nutzt er:

- Engine: [`@ghostery/adblocker-electron`](https://www.npmjs.com/package/@ghostery/adblocker-electron) (MPL-2.0).
- Filterlisten von Brave: [`brave/adblock-lists`](https://github.com/brave/adblock-lists) (`brave-specific.txt`, `brave-social.txt`).
- Dazu EasyList und EasyPrivacy.

Die Listen werden beim ersten Start geladen, als `blocker-engine.bin` im App-Datenordner gespeichert und nach 3 Tagen aktualisiert.
Schlägt der Download fehl, nutzt der Browser den alten Cache oder die eingebauten Ghostery-Listen. Ohne Netz bleibt das Surfen möglich.

## Aufbau

```
electron/main.js          Hauptprozess: Fenster, Tabs (WebContentsView), Werbeblocker, Dateien, Downloads, IPC
electron/default-browser.js  Windows-Registrierung als Browser-Kandidat, Standardbrowser-Erkennung, URL-Argumente
electron/preload.js       Brücke für den Browser-Rahmen (window.nexora)
electron/page-preload.js  Brücke für die Startseite (window.nexoraPage)
src/index.html            Browser-Rahmen (Titelleiste, Tabs, Adressleiste, Seitenleiste, Statuszeile)
src/theme.css             Gemeinsame Gestaltung: Tokens, Schriften (VT323, JetBrains Mono), CRT-Overlay
src/style.css             Stil des Rahmens
src/app.js                Logik des Rahmens
src/start.html/.css/.js   Startseite (Neuer Tab)
src/error.html/.css/.js   Fehlerseite (Seite nicht erreichbar)
src/fonts/                VT323 und JetBrains Mono (lokal, offline)
assets/icon.svg           App-Icon als Vektorquelle (512 × 512, Schrift eingebettet)
assets/icon.png           App-Icon als PNG (512 × 512, für Windows-Fenster nicht genutzt, Fallback für Linux/macOS)
assets/icon.ico           App-Icon für Windows (16–256 px, mehrere Größen)
build/installer.nsh       NSIS: Browser-Einträge bei Installation und Deinstallation
android/                  Android-App (Java, WebView, Gradle)
android/app/src/main/assets/start.html/.css/.js   Mobile Startseite
android/app/src/main/assets/error.html            Fehlerseite (Seite nicht erreichbar)
android/app/src/main/assets/blocklist.txt         Werbe- und Tracker-Domains (offline)
android/tools/gen-blocklist.js                    Erzeugt die Domain-Liste neu
android/app/src/main/java/com/nexora/browser/MainActivity.java   Tabs, Adressleiste, Werbeblocker
```

Das Fenster und die Taskleiste nutzen das eigene Nexora-Icon (orange Kachel mit dunklem „N“ in VT323), nicht das Electron-Standardicon.
Unter Windows kommt `assets/icon.ico` zum Einsatz, sonst `assets/icon.png`.
Der Windows-Build (`npm run dist:win`) setzt `assets/icon.ico` als Icon der `.exe` und der Verknüpfungen.
Solange die App über `npm start` mit `electron.exe` läuft, trägt nur diese Datei noch das Electron-Icon (z. B. im Task-Manager).

## Verhalten der Startseite

Die Startseite läuft in einer eigenen, gesandboxten Ansicht (`sandbox: true`) und bekommt nur die kleine Brücke `window.nexoraPage` (Navigation, Favoriten, Einstellungen).
Beim ersten Verlassen der Startseite tauscht der Hauptprozess diese Ansicht gegen eine normale Web-Ansicht ohne Preload aus.
Webseiten haben daher keinen Zugriff auf `window.nexoraPage`.
Wie in Chrome kann `Zurück` nach der ersten Navigation nicht mehr zur Startseite führen.

## Daten

Auf Android speichert die App Cookies und Webseiten-Daten im App-Speicher; Favoriten und Einstellungen gibt es dort noch nicht.
Auf dem Desktop liegt alles im Electron-Datenordner (`%APPDATA%\Nexora Browser` auf Windows):

- `favorites.json` – Favoriten
- `settings.json` – Scanlines und Akzentfarbe
- `blocker-engine.bin` – zwischengespeicherte Filterlisten
- `Nexora Dateien\` – lokaler Dateiordner

Unter Windows kommen als Browser-Kandidat dazu (nur `http`/`https`, keine Dateizuordnungen):
`HKCU\Software\Clients\StartMenuInternet\Nexora Browser`, `HKCU\Software\Classes\NexoraBrowserHTML` und `HKCU\Software\RegisteredApplications` mit dem Wert `Nexora Browser`.
Bei einer Installation für alle Benutzer liegen dieselben Einträge unter `HKLM`.
Die portable Version schreibt nur nach `HKCU`; diese Einträge lassen sich nach dem Löschen der portablen Datei mit `reg delete` entfernen.

## Prüfen

```sh
npm run check   # Syntaxprüfung aller JS-Dateien
```

## Lizenz

MIT – siehe [LICENSE](LICENSE).

## Bekannte Grenzen

- Seiten im Vollbild (Video) füllen das Fenster, aber nicht den Bildschirm.
- Downloads landen im normalen Downloads-Ordner von Windows.
- `Strg+W` schließt einen Tab auch dann, wenn ein Textfeld auf einer Seite den Fokus hat.
- Die Scanlines liegen nur über dem Browser-Rahmen und der Startseite, nicht über Webseiten (bessere Lesbarkeit).
