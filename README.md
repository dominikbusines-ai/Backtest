# EdgeLog — Trading Backtesting

Minimalistische Next.js-Web-App zur schnellen Erfassung und statistischen Auswertung von Backtest-Trades. Ein Chart-Screenshot kann serverseitig durch Anthropic Claude ausgelesen werden; unsichere Werte bleiben leer und alle erkannten Werte sind bearbeitbar.

## Funktionen

- Separater Menüpunkt „Fehlermuster“: KI-Liste kurzer, belegter Verhaltensmuster aus allgemeinen Notizen und Lernfeldern von Live-Trades/Backtests. Öffnen lädt ausschließlich gespeicherte Ergebnisse (GET, keine KI). „Einmalig erstellen“ oder „Aktualisieren“ erzeugt nur bei geändertem Datenstand eine neue Anthropic-Auswertung. Alte Listen bleiben bei Änderungen und Fehlern sichtbar und werden als älterer Stand markiert.
- Erfolgreiche Fehlerlisten und Live-Prüfungen werden als unveränderliche JSON-Snapshots im privaten Supabase-Storage-Bucket `edgelog-ai-reports-v1` gespeichert, zusätzlich im Browser. Der Server legt den Bucket bei der ersten Erstellung automatisch über den vorhandenen Service-Role-Key an; keine SQL-Migration. Ein SHA-256-Fingerabdruck der Eingaben verhindert erneute KI-Aufrufe für bereits gespeicherte Datenstände. Der Zugriff erfolgt ausschließlich über die serverseitigen App-Routen (bestehende Zugriffsschutz-Anforderungen beachten). Originalnotizen und Trades werden nicht verändert.
- Die Fehlerprüfung verarbeitet Anthropic intern als Stream, wartet auf die vollständige Antwort und bricht nach insgesamt 120 Sekunden ab. Vercel nutzt Fluid Compute (`fluid: true`) mit 180 Sekunden Routenbudget. Unvollständige Antworten werden nicht gespeichert. Schlägt nur die Cloud-Speicherung fehl, bleibt das fertige Ergebnis als Browser-Kopie sichtbar; eine frühere Cloud-Auswertung wird nicht überschrieben. Prüfungen: `node --test tests/*.test.mjs`.
- Belege werden über serverseitig vergebene Textfeld-Referenzen ausgewählt. Die KI schreibt keine Zitate ab; der Server übernimmt den vollständigen Original-Feldtext einschließlich Korrekturen und Negationen. Unbekannte Referenzen oder Live-Muster ohne Zielbeleg verwerfen nur das betroffene Muster. Verbleibende bestätigte Muster werden mit einem dauerhaft gespeicherten Teilständigkeitshinweis angezeigt. Sind alle Zuordnungen ungültig, wird kein neuer Bericht gespeichert und keine Fehlerfreiheit behauptet. Die inhaltliche Zuordnung bleibt eine KI-Einschätzung und kann anhand der Originaltexte überprüft werden.
- Jedes Fehlermuster lässt sich ohne KI-Anfrage als gelöst markieren. Es verschwindet sofort aus „Offene Probleme“ und bleibt mit seinen Belegen unter „Bereits gelöste Probleme“ eingeklappt erhalten. „Wieder öffnen“ nimmt die Markierung zurück, auch wenn die neueste Auswertung das ursprüngliche Muster nicht mehr enthält. Schlägt das Speichern fehl, wird die Änderung zurückgenommen und deutlich gemeldet.
- Textbelege öffnen Trades oder Notizen mit einem sichtbaren Rücklink zur ursprünglichen Fehlermuster-Liste bzw. Live-Fehlerprüfung. Beim Zurückkehren wird zum betreffenden Muster gescrollt und dessen Belegbereich wieder geöffnet, bei gelösten Problemen auch die übergeordnete Untersektion. Der Rückweg startet keine neue KI-Prüfung; normale Aufrufe der Zielseiten zeigen keinen zusätzlichen Rücklink.
- Problemstatus werden geräteübergreifend im vorhandenen privaten Storage-Bucket unter `resolutions/` gespeichert, getrennt von den unveränderlichen KI-Berichten und einzeln je normalisiertem Problemnamen. Keine SQL-Migration erforderlich. Neue KI-Prüfungen erhalten die gelösten Problemnamen und ordnen sinngleiche Formulierungen deren Schlüssel zu. Identische Namen werden zusätzlich ohne KI erkannt; unbekannte KI-Schlüssel dürfen keine Probleme verbergen. Gelöste Probleme werden weder durch neue Berichte noch durch erneute Live-Prüfungen automatisch geöffnet. Die Markierung ist eine Selbsteinschätzung, kein objektiver Verbesserungsnachweis; sinngleiche Formulierungen erkennt die KI möglicherweise nicht immer.
- Nach erfolgreichem Speichern oder Bearbeiten eines Live-Eintrags öffnet sich dessen Detailansicht mit automatischer, separater Fehlerprüfung. KI-Ausfälle ändern den Speicherstatus nicht; „Kein Trade“ und fehlende Texte werden ohne KI-Aufruf gekennzeichnet. Backtests starten keinen automatischen Vergleich. Wiederholungen benötigen Originalzitate sowohl im aktuellen Trade als auch in früher angelegten Quellen; spätere/zeitgleiche Quellen und später bearbeitete allgemeine Notizen sind ausgeschlossen. Frühere Trade-Texte können nachträgliche Erkenntnisse enthalten (keine Versionshistorie). Zählung nach eindeutigen Quellen, getrennt nach Live/Backtest/Notiz – keine sichere Zahl realer Ereignisse oder Charakterdiagnose.
- Fehlerprüfung: serverseitig paginierte Textabfrage, keine Screenshots, keine Schreibzugriffe; über 1.000 Datensätzen oder 120.000 Zeichen wird ausdrücklich abgebrochen statt unbemerkt gekürzt. Zitate werden gegen Originalfelder geprüft, unvollständige Antworten verworfen. Tests ohne reale Nutzertexte/API-Kosten: `node --test tests/mistake-patterns.test.mjs`.

- „Eigene Nachbetrachtungen“ ist zunächst eingeklappt; die einzelnen Einträge lassen sich ebenfalls separat öffnen.
- Tags sind aus der aktiven Oberfläche entfernt (Erfassung, Trades, Details, Analyse und Einstellungen); die Tag-Verwaltungskomponente wird nicht mehr eingebunden. Tag-Tabellen, Kategorien, API-Routen und gespeicherte Verknüpfungen bleiben erhalten. Trade-Bearbeitungen ändern `trade_tags` nicht mehr, auch bei leeren oder veralteten `tag_ids`. Bereits vorhandene Entwürfe neuer Trades behalten ihre Tag-IDs; die Bild-KI ordnet keine Tags mehr automatisch zu. Statistiken berücksichtigen alle Einträge des gewählten Modus ohne Tag-Filter. Schutzprüfungen: `node --test tests/tag-preservation.test.mjs`.

- Instrumentauswahl: Backtests ausschließlich `MNQ SEP26` / `MES SEP26`; neue Live-Einträge bis 13.09.2026 `MNQU26` / `MESU26`, ab 14.09.2026, 00:00 Europe/Berlin, automatisch `MNQZ26` / `MESZ26`. Grundlage: [CME Roll Dates](https://www.cmegroup.com/trading/equity-index/rolldates.html), September-Verfall am 18.09.2026. Dies implementiert diesen einen September-Rollover, keine weiteren Quartale.
- Die Instrumentliste gilt auch für das KI-Ausgabeschema und die serverseitige Speicherung. Bestehende Trades behalten beim Bearbeiten ihren gespeicherten Kontrakt; neue Auswahlmöglichkeiten folgen der aktuellen Liste. Offene und wiederhergestellte neue Entwürfe werden nach Produkt (MNQ/MES) angepasst. Prüfungen: `node --test tests/instruments.test.mjs`.

- Schlichte Startseite für allgemeine Notizen: optionaler Titel, Bearbeiten/Löschen, lokale Entwurfssicherung und Speicherung in Supabase
- Notizen können bis zu acht Bilder enthalten. „Bilder hinzufügen“ oder Einfügen aus der Zwischenablage im Bildbereich; Antippen öffnet die Großansicht mit Stift, Pfeil, Rechteck, drei Farben und Rückgängig. „Fertig“ übernimmt Markierungen in den Entwurf, „Notiz speichern“ sichert sie geräteübergreifend. Auch bestehende Notizen lassen sich ergänzen; Bilder und Markierungen bleiben nach Navigation erhalten.
- Original-Uploads werden im Browser auf höchstens 2000 Pixel verkleinert (JPEG, höchstens 3 MB je Bild). Die Markierungen liegen separat und bleiben bearbeitbar. Pro Bild sind 100 Markierungen bzw. insgesamt 4000 Punkte möglich. Bildinhalte werden nicht an die KI für Notiztitel oder Kurzfassungen gesendet.
- „Bilder durchsehen“ unter Analyse öffnet die Bilder des ausgewählten Modus in Großansicht; unter Trades gilt die aktuelle Filterung. Vor/Zurück, Pfeiltasten und horizontales Wischen wechseln direkt zwischen den Bildern, neueste zuerst. Einträge ohne Bild werden übersprungen; Zähler, Instrument und Marktdatum dienen zur Orientierung. Benachbarte Bilder werden vorgeladen, nicht die gesamte Sammlung.
- Leere Notiztitel werden beim Speichern mit Anthropic ergänzt; eigene Titel bleiben erhalten. Bei KI-Fehlern wird die Notiz trotzdem gespeichert, mit einem Hinweis.
- Jede gespeicherte Notiz lässt sich per Knopfdruck in 1–2 Sätzen zusammenfassen. Kurzfassungen werden pro Notizversion im aktuellen Browser gespeichert; nach Bearbeitung muss die Kurzfassung neu erstellt werden. Keine weitere Datenbankmigration erforderlich.
- Die Trade-Erfassung bleibt unter `/backtest` erreichbar; vorhandene Trade-Entwürfe bleiben erhalten
- Schnelle Trade-Erfassung mit Drag-and-Drop-Screenshot
- Kennzeichnung jedes Eintrags als Backtest oder echter Live Trade
- Optionale Pre-Trade-Bewertung: eigene Bedingungen für die Trendüberzeugung, mit Entwurfssicherung und Anzeige in den Trade-Details
- Strukturierte KI-Extraktion ohne Bewertung des Trades
- Eigener „Kein Trade“-Modus für bewusst ausgelassene Entries und unlogische Setups
- Automatische Berechnung des geplanten Risk-to-Reward
- Trade-Tabelle mit Zeitraum-, Instrument-, Richtungs-, Ergebnis-, Confidence-, Kontext- und R:R-Filtern
- Detailansicht, Bearbeitung und Löschung
- Kennzahlen: Trades, Kein Trade, Wins, Losses, Break-even, Winrate, Ø R, Gesamt-R, Ø Gewinner/Verlierer, Ø geplantes R:R, Profit Factor und Expectancy
- Vollständig getrennte Analyse von Backtests und Live Trades
- iPhone-optimierte Bedienung mit Safe-Area-Unterstützung, mobiler Navigation und Kartenansichten
- Private Supabase-Storage-Bucket für Screenshots

## Technischer Aufbau

- Next.js 16 mit App Router und TypeScript
- Tailwind CSS
- Supabase Postgres und Supabase Storage
- Anthropic Messages API mit strukturiertem JSON-Schema
- Vercel-kompatible Route Handler

Der `SUPABASE_SERVICE_ROLE_KEY` und der `ANTHROPIC_API_KEY` werden ausschließlich in serverseitigen Route Handlern verwendet. Sie werden niemals an den Browser ausgeliefert.

## 1. Lokal einrichten

Voraussetzung: Node.js in einer von Next.js unterstützten Version.

```powershell
npm.cmd install
Copy-Item .env.example .env.local
```

Anschließend die Werte in `.env.local` eintragen.

## 2. Supabase vorbereiten

Für die neue Startseite einmal `supabase/migrations/007_journal_notes.sql` im Supabase SQL Editor ausführen. Erst danach können Notizen geräteübergreifend gespeichert werden. Ungespeicherte Notizentwürfe bleiben nur im aktuellen Browser erhalten. Bei leerem Titel oder beim Klick auf „Kurz zusammenfassen“ wird nur der Text der betreffenden Notiz an Anthropic gesendet. Es gelten dieselben Zugriffsschutz-Anforderungen wie für Trades (siehe unten).

Notizbilder benötigen keine weitere SQL-Migration. Der Server legt den privaten Storage-Bucket `edgelog-note-images-v1` automatisch an. Bildlisten und Markierungen werden dort als unveränderliche JSON-Versionen gespeichert und über `journal_notes.updated_at` zugeordnet; die Version wird vor der SQL-Änderung geschrieben, sodass ein fehlgeschlagenes oder konkurrierendes Speichern die bisherigen Bilder nicht überschreibt. Alte Notizen ohne Bildversion bleiben lesbar. Entfernen eines Bildes löst nur die Zuordnung in der neuen Notizversion; alte Versionen und unzugeordnete Uploads werden nicht automatisch aus Storage gelöscht. Dateien sind über kurzlebige signierte URLs erreichbar; die App-Routen setzen denselben externen Zugriffsschutz wie der übrige persönliche Journalzugang voraus.

Bei bestehenden Installationen vor dem Deployment der Pre-Trade-Bewertung die Datei `supabase/migrations/005_pre_trade_assessment.sql` im Supabase SQL Editor ausführen. Sie ergänzt ein optionales Textfeld; bestehende Trades bleiben erhalten.

1. Ein neues Supabase-Projekt erstellen.
2. Im Supabase SQL Editor die Dateien aus `supabase/migrations/` in numerischer Reihenfolge vollständig ausführen.
3. Unter **Project Settings → API** die Project URL und den `service_role`-Key kopieren.
4. Folgende Werte in `.env.local` eintragen:

```env
NEXT_PUBLIC_SUPABASE_URL=https://IHR_PROJEKT.supabase.co
SUPABASE_SERVICE_ROLE_KEY=IHR_SERVICE_ROLE_KEY
```

Das SQL-Schema erstellt:

- `trades`
- `tags`
- `trade_tags`
- optionale Nachbetrachtungen pro Trade
- Eintragstyp für Backtest oder Live Trade; bestehende Einträge bleiben Backtests
- `tag_categories`
- Indizes für die wichtigsten Filter
- den privaten Storage-Bucket `trade-screenshots`
- alle Startkategorien und Start-Tags

Row Level Security ist auf allen Tabellen aktiv. Der Browser greift nicht direkt auf Supabase zu; sämtliche Datenoperationen laufen serverseitig über die App.

## 3. Anthropic konfigurieren

Einen API-Key in der Anthropic Console erstellen und ausschließlich serverseitig eintragen:

```env
ANTHROPIC_API_KEY=IHR_ANTHROPIC_API_KEY
ANTHROPIC_VISION_MODEL=claude-haiku-4-5
```

`ANTHROPIC_VISION_MODEL` ist optional. Das gewählte Modell muss Bildeingaben und strukturierte Ausgaben unterstützen.

Die Analyse ist ausdrücklich auf sichtbare Datenerfassung beschränkt. Nicht zuverlässig erkennbare Angaben werden als `null` zurückgegeben. Die KI bewertet weder Setup noch Entry.
Nicht erkannte Confidence-Werte werden mit `0` ausgegeben, damit das strukturierte Schema innerhalb der Anthropic-Grenzen bleibt.

## 4. Starten und prüfen

```powershell
npm.cmd run dev
```

Danach `http://localhost:3000` öffnen.

Qualitätsprüfungen:

```powershell
npm.cmd run lint
npm.cmd run build
```

## 5. Auf Vercel bereitstellen

1. Das Projekt in ein Git-Repository übertragen und mit Vercel verbinden.
2. In den Vercel Project Settings alle Variablen aus `.env.example` anlegen.
3. `NEXT_PUBLIC_APP_URL` auf die endgültige HTTPS-Domain setzen.
4. Deployment ausführen. Zusätzliche Build-Einstellungen sind nicht erforderlich.

### Wichtiger Zugriffsschutz

Das MVP ist als persönliche Single-User-App ohne eigenes Login ausgelegt. Die API-Endpunkte verwenden serverseitig den Supabase-Service-Key. Eine öffentlich erreichbare Instanz muss deshalb über Vercel Deployment Protection oder eine vorgeschaltete Authentifizierung geschützt werden. Ohne Zugriffsschutz könnten Dritte Daten lesen oder verändern. Der Service-Key selbst bleibt trotzdem serverseitig und darf niemals das Präfix `NEXT_PUBLIC_` erhalten.

## Daten- und Screenshot-Schutz

- Screenshots liegen in einem privaten Bucket.
- Die App erzeugt nur kurzlebige signierte URLs zur Anzeige.
- Bilder werden vor der Analyse clientseitig verkleinert, wenn sie zu groß sind.
- Der Anthropic-Aufruf und der Supabase-Upload erfolgen serverseitig.
- In Git werden `.env` und `.env.local` ignoriert.

## Kennzahlen

- **Winrate:** Gewinner / alle gefilterten Trades
- **Kein Trade:** Wird separat gezählt und nicht in Winrate oder R-Kennzahlen einbezogen
- **Ø R / Expectancy:** Summe der vorhandenen R-Ergebnisse / Trades mit R-Ergebnis
- **Profit Factor:** Summe positiver R-Ergebnisse / Betrag der Summe negativer R-Ergebnisse
- **Tag-Kombination:** Ein Trade wird nur berücksichtigt, wenn er alle ausgewählten Tags enthält
- **Backtest/Live:** Beide Bereiche werden getrennt berechnet und nicht miteinander vermischt

MFE und MAE sind optionale numerische Felder und werden gespeichert, derzeit aber nicht als eigene Analysekennzahl verwendet.
