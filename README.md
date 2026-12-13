# MinoBotto Fabric Auto-Start Mod (Minecraft 1.21.11)

Leichtgewichtige Fabric-Companion-Mod für **MinoBotto (Bot-Father & Kinderbots)** auf Minecraft **1.21.11**:

- **Automatischer Bot-Start beim Öffnen der LAN-Welt:** Liest den echten LAN-Port aus, aktualisiert `~/.hermes/profiles/minobotto/minecraft/server.json` automatisch und startet `play.sh`.
- **Sauberes Beenden:** Stoppt MinoBotto + alle Kinderbots automatisch, sobald die Welt geschlossen wird.
- **Hebt das 8-Spieler-LAN-Limit auf:** Überschreibt `IntegratedServer.getMaxPlayers()` dynamisch mit `maxLanPlayers` (Standard: **24 Spieler** — auch live per `/minobotto maxplayers` änderbar!), sodass Kinder + MinoBotto + viele Kinderbots gemeinsam spielen können.
- **In-Game-Befehle:**
  - `/minobotto start` — startet MinoBotto (öffnet bei Bedarf automatisch LAN)
  - `/minobotto stop` — stoppt MinoBotto und alle Kinderbots
  - `/minobotto restart` — startet MinoBotto neu
  - `/minobotto status` — zeigt Status, PID, Port und aktuelles Spielerlimit
  - `/minobotto maxplayers <anzahl>` — setzt das LAN-Spielerlimit (ab nächstem Welt-Start)
  - `/minobotto reload` — lädt `config/minobotto.json` neu

## Installation (PrismLauncher)

1. In der PrismLauncher-Instanz für **Minecraft 1.21.11**:
   - **Fabric Loader** (`>= 0.16.0`, empfohlen `0.20.1`) installieren
   - **Fabric API** (`0.141.7+1.21.11`) in den `mods/`-Ordner legen
2. Gebaute Mod-JAR (`build/libs/minobotto-1.0.0.jar`) in den `mods/`-Ordner kopieren.
3. Welt starten und im Pausenmenü auf **„Im LAN öffnen“** klicken — MinoBotto startet automatisch!

## Konfiguration (`config/minobotto.json`)

Wird beim ersten Start automatisch erzeugt:

```json
{
  "autoStartOnLanOpen": true,
  "autoOpenLanOnWorldStart": false,
  "defaultLanPort": 12345,
  "maxLanPlayers": 24,
  "allowCheats": true,
  "maxChildren": 10,
  "playScriptPath": "/home/<user>/.hermes/profiles/minobotto/scripts/play.sh",
  "serverJsonPath": "/home/<user>/.hermes/profiles/minobotto/minecraft/server.json",
  "botHost": "127.0.0.1",
  "botUsername": "MinoBotto",
  "startupDelayMs": 2000
}
```

Tipp: Mit `"autoOpenLanOnWorldStart": true` öffnet sich die Welt direkt beim Laden automatisch auf Port `12345` und MinoBotto joint ohne einen einzigen Klick.

## Bot-Verhalten und Installation der Bot-Skripte

Die JAR startet den Bot; die eigentliche Spiellogik liegt in [`companion/`](companion/). Ein JAR-Update allein aktualisiert diese Skripte nicht. Zur [Auswertung der Spielrunde und den KI-Vorbildern](docs/spielverhalten.md).

Mit Node 22+ und npm, aus dem Repository-Stamm, bei gestopptem Bot:

```sh
profile="$HOME/.hermes/profiles/minobotto"
mkdir -p "$profile/scripts" "$profile/structures"
cp companion/scripts/*.mjs companion/scripts/play.sh "$profile/scripts/"
cp companion/structures/*.json "$profile/structures/"
cp companion/package*.json "$profile/"
(cd "$profile" && npm ci --ignore-scripts)
```

Ein vorhandener Symlink `scripts/node_modules` hat bei Node Vorrang vor den neu installierten Abhängigkeiten: für bestehende Installationen entweder das bewährte lokale Paketset beibehalten oder den Symlink **nach Prüfung** entfernen. Gespeicherte Bauprojekte, Gedächtnis, LAN-Port und Chatverläufe werden nicht aus Git installiert. Das lokale Modell `minobotto-fast` bleibt für Gespräche zuständig. Den nächsten Weltstart übernimmt weiterhin die Fabric-Mod.

Tests im Checkout: `cd companion && npm ci --ignore-scripts && npm test`. Die ausführlichen Weltmodell- und Dialogtests (`npm run test:world-model`) benötigen zusätzlich Ollama mit `minobotto-fast` auf `127.0.0.1:11434`.

## Selber bauen

Benötigt **JDK 25** zum Bauen (Gradle 9 / Fabric Loom 1.19; das gebaute Mod-JAR läuft auf **Java 21+**):

```bash
./gradlew build
```

Die fertige Mod liegt anschließend unter `build/libs/minobotto-1.0.0.jar`.
