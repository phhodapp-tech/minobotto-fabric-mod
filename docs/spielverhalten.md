# MinoBottos Verhalten: Was aus der Spielrunde folgt

In der letzten ausgewerteten LAN-Runde war der Berserker nach dem Einschalten 44 Minuten und 31 Sekunden aktiv. „Beruhige dich wieder“ führte zu keinem Moduswechsel. Das einzige protokollierte Ende war `shutdown`. Es gab 222 Vergeltungsereignisse; das sind keine 222 nachgewiesenen Treffer. Manche Todesmeldungen mit Team-Präfix landeten sogar als vermeintliche Spielerbeiträge im Chat. Das Ereignisprotokoll enthält keine Blockspur, aus der sich ein konkreter Türstau dieser Runde rekonstruieren ließe.

## Zwei Vorbilder statt einer neuen KI-Engine

Valve beschreibt in *The AI Systems of Left 4 Dead*, wie eine Aktion eine andere unterbrechen kann und wie der Bot beim Wiederaufnehmen prüft, ob die alte Aktion noch sinnvoll ist.[1] Für MinoBotto ist die wichtige Unterscheidung: „Bleib hier“ ist ein eigener, gültiger Zustand; „Geh weg“ gibt ihm seine eigene Arbeit zurück. Ein Kampfeffekt darf nicht das letzte Wort über beide Befehle haben.

Jeff Orkin beschreibt in *Three States and a Plan*, wie F.E.A.R. bei einer versperrten Tür seinen Plan an den tatsächlichen Weltzustand anpasst.[2] Für Minecraft genügt eine kleinere Lösung: feststellen, ob eine Tür bedienbar ist und ob sie wirklich geöffnet wurde. Dieselbe Regel gilt fürs Inventar: `/give` abgeschickt ist nicht dasselbe wie Gegenstand erhalten.

Dies sind übertragene Entwurfsprinzipien, keine Übernahme fremden Spielcodes und kein vollständiger GOAP-Planer.

## Sources

[1] https://steamcdn-a.akamaihd.net/apps/valve/2009/ai_systems_of_l4d_mike_booth.pdf
[2] https://gdcvault.com/play/1013282/Three-States-and-a-Plan
