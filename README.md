<div align="center">

# Handels- und Buchhaltungssystem für Goldgeschäfte

**Eine vollständige Branchenlösung für den Gold- und Schmuckhandel — von Grund auf entwickelt und im täglichen Produktiveinsatz.**

React 19 SPA · modulare Laravel-13-API · MySQL 9 · durchgehend rechts-nach-links (RTL)

<img src="docs/screenshots/reports.jpg" alt="Auswertungen" width="860">

</div>

---

## Worum es geht

Buchhaltung für ein Goldgeschäft ist keine gewöhnliche Rechnungssoftware. In dieser Branche **ist die Ware zugleich Zahlungsmittel**: Ein Kunde bringt 30 Gramm Altgold, tauscht es gegen zwei Münzen und Bargeld und verlässt den Laden, während er dem Geschäft noch 4 Gramm Gold schuldet und das Geschäft ihm Rial schuldet. Jedes Konto hat deshalb **zwei Seiten zugleich** — einen Rial-Saldo *und* einen Warensaldo je Produkt. Beide müssen über Teilzahlungen, Rechnungsstornos, Werkstattaufträge, Anlegereinlagen und monatliche Ertragsabgrenzung hinweg korrekt bleiben.

Dieses Repository enthält das gesamte System: **119 API-Endpunkte in 17 Fachmodulen, 26 Oberflächen, 33 Migrationen, rund 31.000 Zeilen Code** — im echten Geschäftsbetrieb.

> **Zur Sprache.** Die Oberfläche ist vollständig persisch und rechts-nach-links, weil die Anwender Mitarbeiter eines Juweliers im Iran sind. Die Code-Kommentare sind aus demselben Grund auf Persisch. Diese Dokumentation ist die deutsche Erläuterung des Systems.

---

## Die fachliche Herausforderung

Vier Eigenheiten der Branche haben die gesamte Architektur geprägt.

### 1. Jeder Preis wird berechnet, nie eingetippt

Gold hat keinen Festpreis. Er entsteht pro Gramm aus dem Tageskurs:

```
nach Fertigungslohn = Grundpreis + Lohn        Lohn: % des Grundpreises oder Festbetrag
nach Aufschlag      = + Gewinnaufschlag        Aufschlag: % des neuen Werts oder Festbetrag
Bemessungsgrundlage = nach Aufschlag − Grundpreis   (nur die Marge wird versteuert)
MwSt.               = Bemessungsgrundlage × 9 %
Preis je Gramm      = nach Aufschlag + MwSt.   → × Gewicht = Rechnungsposition
```

Jeder der **15 Produktbasistypen** (Neugold, Altgold, Feingold, Parsian, Barren, Münzen, Devisen, Silber, Safran, Bargeld …) besitzt ein eigenes Feldschema und eine eigene Formel — bei Barren etwa wird der Einheitspreis zuvor über das Feingehaltsverhältnis 995/750 umgerechnet. Das Frontend erzeugt die passenden Eingabefelder aus diesem Schema und zeigt die Aufschlüsselung live an; **die API berechnet anschließend jeden Betrag aus den Rohwerten neu und verwirft, was der Client geschickt hat.**

<img src="docs/screenshots/trade-wizard.jpg" alt="Erfassung eines Handelsvorgangs mit Live-Preisaufschlüsselung" width="760">

### 2. Konten haben zwei Seiten

Der Saldo eines Kontakts besteht aus einem Rial-Betrag **und** einem Saldo je Produkt. Für Händlerkonten gilt durchgehend dieselbe Vorzeichenregel, sichtbar auf jeder Karte:

| Vorgang | Ware | Rial |
|---|---|---|
| Wir kaufen | − | + |
| Wir verkaufen | + | − |
| Wir erhalten | + | — |
| Wir zahlen | − | — |

Ein positiver Wert bedeutet: *wir schulden*. Diese Regel über Rechnungszeilen, Kartenköpfe, verknüpfte Händlerkonten und Auswertungen hinweg konsistent zu halten, war ein eigener Arbeitsblock.

### 3. Rechnungen sind stornierbar — und Stornos wirken in Ketten

Eine Rechnung bündelt Handelspositionen und gegebenenfalls Anlagevorgänge. Sie durchläuft `Entwurf → bezahlt` und lässt sich jederzeit zurück in den Entwurf holen. Das muss ihre Rial-Wirkung, ihre Warenwirkung, ihre Bestandswirkung und ihre Protokollspuren exakt rückgängig machen.

Jeder Anlagevorgang legt beim Buchen einen **Storno-Schnappschuss** an: welche Anlage er erzeugt hat, welches Delta er geschrieben hat, welches Ertragsverhältnis er verschoben hat, welche Protokoll- und Buchungszeilen er angelegt hat. Ein Storno spielt diesen Schnappschuss rückwärts ab.

Heikel sind die Abhängigkeiten. Wer Rechnung 1 storniert, muss alles aussetzen, was darauf steht — und diese Kette reicht mehrere Ebenen tief:

```
Rechnung 1  ·  Einlage 90 g Gold
   ├── Rechnung 2  ·  Umwandlung 50 g → 45 Münzen
   │        └── Rechnung 4  ·  Ertragsauszahlung auf die Münzen
   └── Rechnung 3  ·  Entnahme 20 g
```

Rechnung 4 berührt Rechnung 1 nie direkt — sie sitzt auf der Anlage, die Rechnung 2 *erzeugt* hat. Die Abhängigkeitssuche ist deshalb transitiv: Ausgangspunkt sind die Anlagen des stornierten Vorgangs; danach werden alle späteren Vorgänge der Reihe nach durchlaufen, und sobald einer davon selbst eine Anlage erzeugt, wächst die Menge um diese Anlage. Jede Abhängigkeit wird von hinten nach vorn zurückgerollt, als ausgesetzt geparkt und beim erneuten Buchen automatisch in ihrer ursprünglichen Reihenfolge wieder angewendet.

### 4. Erträge laufen auf dem persischen Kalender

Anleger bringen Kapital **in Ware ein** (180 Gramm Feingold, 25 Münzen) — zu einem Monatssatz, und ihr Ertrag wächst in derselben Einheit. Die Perioden folgen **Jalali-Monatsgrenzen**, nicht 30-Tage-Jahrestagen, und der erste Teilmonat wird taggenau gewichtet. Veränderungen mitten im Monat — eine Einlage, eine Entnahme, eine Umwandlung in ein anderes Produkt — werden über eine Ausgleichsspalte verrechnet, sodass kein Tag doppelt zählt und keiner verloren geht.

Die Abgrenzung erledigt ein geplanter Befehl (`investments:accrue`, täglich um 03:00) und schreibt dabei jedes Mal eine aufgeschlüsselte Archivzeile — jede Zahl auf dem Bildschirm lässt sich also bis auf die Tage zurückverfolgen, aus denen sie entstanden ist. Gerundet wird **tatsächlich, nicht nur in der Anzeige**: Rial-Erträge auf die nächsten 100.000 aufgerundet, Gold auf drei Nachkommastellen, und der gerundete Wert ist der gespeicherte Wert — es wird kein verdeckter Rest weitergeschleppt.

<img src="docs/screenshots/investors.jpg" alt="Anlegerübersicht" width="760">

---

## Architektur

<img src="docs/architecture.svg" alt="Systemarchitektur" width="100%">

**Ein modularer Monolith, kein Controller-Haufen.** Jedes der 17 Module unter `backend/app/Modules/` bringt eigene Routen, Form Requests, Controller, Services und Models mit; die Routen werden über ein Glob auf `Modules/*/routes.php` automatisch eingelesen — ein neues Modul braucht keinen zentralen Eintrag. Controller bleiben schlank, **jede Geldregel lebt in einem Service**. Dieselbe Logik bedient dadurch die HTTP-API, den Scheduler und die Konsolenbefehle.

**Das Frontend hat eine API-Fassade mit zwei Implementierungen.** `api/index.js` wählt anhand einer einzigen Umgebungsvariable zwischen `rest.js` (Laravel) und `local.js` — einer vollständigen localStorage-Umsetzung derselben Schnittstelle. Die Oberfläche kann beides nicht unterscheiden; genau so läuft die Demo ganz ohne Backend.

**Der Zustand liegt in einem kleinen externen Store**, nicht in einem Framework. `lib/db.js` plus `useSyncExternalStore` gibt jeder Oberfläche einen synchronen Lesezugriff auf den aktuellen Datenbestand; darüber liegt eine ETag-Tabelle, sodass unveränderte Sammlungen als 304 mit null Byte zurückkommen.

### Performance

Das System läuft den ganzen Tag auf bescheidener Hardware über iranische Leitungen. Der Datenpfad wurde deshalb gegen eine Kopie der Produktivdatenbank gemessen und optimiert:

| | vorher | nachher |
|---|---|---|
| Übertragung je Aktualisierung | 3,99 MB | **1,05 MB** (−74 %), **0 Byte** bei unverändertem Stand |
| Archivseite | 2.981 Zeilen an den Browser | **25** (serverseitige Pagination) |
| Speichervorgang | 141 ms | **29 ms** |

Die Bausteine: gzip-Middleware, Conditional GET mit ETags und clientseitiger ETag-Tabelle, `ListQuery::paged` mit harter Obergrenze je Seite, verschlankte Model-Payloads (`$hidden`), Beseitigung der N+1-Abfragen in den heißen Listen-Endpunkten, zusammengesetzte Indizes auf den häufigen Abfragepfaden sowie Schreibvorgänge, die nicht mehr auf eine vollständige Aktualisierung warten.

---

## Funktionsumfang

| Bereich | Inhalt |
|---|---|
| **Kunden** | Kontakte, Rechnungen mit mehreren Positionen, Entwürfe, Zahlungsverlauf, Zweiseiten-Saldo |
| **Markt** | Händlerkonten, Hawala zwischen Partnern, Devisen- und Feingoldhandel |
| **Anlagen** | Kapital in Ware, Monatsertrag, Entnahme, Umwandlung, Ertragsthesaurierung, stornierbar |
| **Werkstatt** | Reparaturaufträge über vier Stufen, Gold ein und aus, Anzahlungen |
| **Labor** | Schmelzen und Feingehaltsprüfung mehrerer Materialien, automatische Goldzugabe-Verrechnung |
| **Kasse** | Ein- und Auszahlungen, POS-Geräte, Banküberweisungen, laufende Verbindlichkeiten |
| **Bestand** | Live-Bestand je Produkt, Einlagen, Bewertung |
| **Auswertungen** | GuV über frei wählbare Zeiträume, Kennzahlen, Umsatz und Bestand je Produkt |
| **Revision** | Vollständiges Änderungsprotokoll mit Vorher-/Nachher-Werten, Papierkorb gelöschter Datensätze |
| **Verwaltung** | Produkte und Kategorien, Bankkonten, Benutzer und Rollen, Personal, vier Archivansichten |

---

## Technologie-Stack

| Ebene | Wahl | Begründung |
|---|---|---|
| Oberfläche | React 19 + Vite 6 | Schneller Entwicklungszyklus, wenig Framework-Overhead |
| Styling | Tailwind CSS v4 | Gold-auf-Schwarz-Thema, durchgehend RTL |
| Animation | Framer Motion | Übergänge für Karten und Dialoge |
| Diagramme | Recharts | Visualisierung der Auswertungen |
| Datum | Eigene Jalali-Implementierung | Ohne Abhängigkeit; das Geschäft denkt in Jalali-Monaten |
| API | Laravel 13 (PHP 8.3+) | Modularer Monolith, Eloquent, Scheduler |
| Authentifizierung | Sanctum-Token + Rollen-Gate | `super` und `staff` |
| Datenbank | MySQL 9, utf8mb4 | 33 Migrationen |

---

## Installation

**Backend**

```bash
cd backend && composer install && cp .env.example .env && php artisan key:generate
```

```bash
php artisan migrate --seed && php artisan serve
```

**Frontend**

```bash
cd frontend && npm install && cp .env.example .env && npm run dev
```

Anmeldung mit `admin` / `admin` (der Seeder legt zusätzlich ein Konto `staff` / `staff` an). Damit die monatliche Ertragsabgrenzung fortschreitet, `php artisan schedule:work` laufen lassen oder den üblichen Cron-Eintrag setzen.

### Demo ohne Backend

```bash
cd frontend && npm run demo
```

Führt die gesamte Anwendung mit erfundenen Beispieldaten im `localStorage` aus — **ohne Server, ohne Datenbank**. Nichts verlässt den Browser; Löschen der Website-Daten setzt alles zurück.

`vercel.json` im Wurzelverzeichnis veröffentlicht genau das als statische Seite (`npm run build:demo` nach `frontend/dist`, inklusive SPA-Rewrites).

---

## Projektstruktur

```
backend/
  app/Modules/<Fachbereich>/   routes.php · Http/{Controllers,Requests} · Services · Models
    Trading/                   Rechnungen, Preisformeln je Basistyp
    Settling/                  Zahlungen, Zuordnung, Hawala, Händlerverrechnung
    Investing/                 Anlagevorgänge, Storno-Schnappschüsse, Ertragsabgrenzung
    Workshops/ Laboratory/     Reparatur- und Prüfprozesse
    Banking/ Stock/ Contacts/ Catalog/ Reporting/ Auditing/ Identity/ …
    Shared/                    ListQuery, ConditionalGet, CompressJsonResponse
  database/migrations/         33 Migrationen
frontend/src/
  pages/                       26 Oberflächen
  components/                  27 gemeinsame Komponenten
  domain/                      reine Berechnung — Preise, Konten, Verrechnung, Erträge
  api/                         index.js als Fassade → rest.js | local.js
  lib/                         Store, Jalali-Datum, Formatierung, Demo-Daten
  hooks/                       useDB, useServerPage, usePaged
docs/                          Architekturdiagramm, Screenshots
```

---

<div align="center">

Entwickelt und betreut von **Erfan Dadashpour**

</div>
