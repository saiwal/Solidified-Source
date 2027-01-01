# Seitenverwaltung

Der Admin-Bereich (`/admin`) ist nur für Hub-Administratoren sichtbar. Seine Bereiche
stehen links. Die meisten Formulare haben eine Schaltfläche **Speichern**. Änderungen betreffen
alle auf dem Hub, also lohnt es sich, den Hinweis zu einer Einstellung zu lesen, bevor du sie änderst.

![Der Admin-Bereich, geöffnet auf Übersicht](../../../admin/en/index/admin.png)

<!-- summary -->
## Übersicht

Ein Überblick über den Hub: Kontosummen (**Gesamt**, **Blockiert**, **Abgelaufen**,
**Läuft bald ab**), **Kanäle**, **Ausstehende Registrierungen**, **Wartende Nachrichten**,
die auf Zustellung warten, die Hubzilla-**Version** und die **Aktiven Plugins**. Eine wachsende
Warteschlange oder ein Stapel ausstehender Registrierungen braucht meist Aufmerksamkeit.

<!-- site -->
## Seite

Hub-weite Konfiguration, in Gruppen:

- **Identität**: **Site name**, Ort, Banner/Logo, die Texte **Admin info** und **Seiteninfo** auf der Seiteninfo-Seite, die Systemsprache und das **Default theme**.
- **Registrierung**: die **Registration policy** (offen, mit Freigabe, geschlossen), Tages- und Pro-IP-Grenzen, Mindestalter, E-Mail-Bestätigung, Einladungscodes und ob automatisch ein Kanal angelegt wird. **Default permission role for new accounts** bestimmt, mit welcher Kanalart Neue starten.
- **Besucher und Startseite**: was abgemeldete Besucher sehen – das Anmeldefeld, die Besucher-Startseite, der öffentliche Stream (**firehose**) und ob Besucher ihn ohne Anmeldung öffnen dürfen, sowie die Community-/Entdecken-Seiten.
- **Verzeichnis**: **Force-publish all profiles to site directory** und der zu nutzende **Directory server**.
- **E-Mail**: Absendername und -adressen für Systemmails.
- **Leistung und Zustellung**: Netzwerk-Timeout, Zustellintervall, Zustellungen pro Prozess, Abrufintervall und **Maximum load average** (darüber pausieren Hintergrundjobs), dazu Bildgrößengrenzen und wie lange importierte Inhalte aufbewahrt werden.
- **Netzwerk**: SSL-Prüfung, ein ausgehender Proxy sowie Freundes-Domain- oder Beitragsfilter.

<!-- accounts -->
## Konten

Jedes registrierte Konto mit Kanälen, letzter Anmeldung und Erstellungsdatum.
**Du**, **Admin**, **Blockiert**, eine Dienstklasse oder ein Ablaufdatum stehen nur
dann neben der E-Mail, wenn sie zutreffen.

- **Finden**: Suche nach E-Mail oder Kanalname und wechsle zwischen **Alle**, **Ausstehend**, **Blockiert**, **Läuft ab** und **Admins**. Sortiert wird mit **Sortieren nach** und dem Pfeil daneben oder per Klick auf eine Spaltenüberschrift.
- **Kanalnamen** öffnen den jeweiligen Kanal.
- **Genehmigen** und **Ablehnen** beantworten eine ausstehende Registrierung. **Unbestätigt** heißt, dass die E-Mail noch nicht bestätigt wurde.
- **Klicke auf ein Konto**, um es zu öffnen. Dort änderst du die **Dienstklasse**, setzt ein Datum **Testzeitraum endet** (danach fällt das Konto auf die Standardklasse zurück; eines ohne eigene Klasse kann sich nicht mehr anmelden, bis du ein späteres Datum setzt) oder setzt das Passwort zurück. **Generieren** erzeugt ein starkes Passwort.
- **Blockieren** / **Blockierung aufheben** sperrt die Anmeldung oder gibt sie wieder frei. **Löschen** entfernt das Konto mit allen seinen Kanälen. Beides geht nicht beim eigenen Konto.
- **Wähle mehrere Konten aus**, um sie zusammen zu blockieren, freizugeben oder ihre Dienstklasse zu setzen, oder mehrere Registrierungen, um sie zusammen zu genehmigen oder abzulehnen.

<!-- service-classes -->
## Dienstklassen

Dienstklassen sind Vorlagen für Ressourcengrenzen, etwa wie viele Kanäle, wie viel Speicher
und wie viele Verbindungen ein Konto haben darf. 0 heißt unbegrenzt.

- **Dienstklasse erstellen**, dann ihre Grenzen ausfüllen. Namen dürfen Buchstaben, Ziffern, `_` und `-` enthalten.
- **Als Standard festlegen** gibt diese Klasse neuen Konten.
- Eine Klasse weist du einem Konto unter **Konten** zu, indem du das Konto öffnest.

<!-- channels -->
## Kanäle

Alle Kanäle auf dem Hub, mit Adresse, E-Mail des Kontos und wann sie zuletzt
aktiv waren, zuletzt etwas geschrieben haben und erstellt wurden. **Du**,
**Zensiert** und **Code erlaubt** stehen nur neben dem Namen, wenn es zutrifft.

- **Finden**: Suche nach Name, Adresse oder E-Mail und wechsle zwischen **Alle**, **Zensiert** und **Code erlaubt**. Sortiere mit **Sortieren nach** und dem Pfeil daneben oder per Klick auf eine Spaltenüberschrift.
- **@Adressen** öffnen den Kanal.
- **Klick auf einen Kanal** öffnet ihn. Seine E-Mail führt zum Konto.
- **Zensieren** hält einen Kanal aus der Verzeichnissuche und den öffentlichen Streams dieser Seite heraus. Seine eigene Seite bleibt offen.
- **Code erlauben** lässt einen Kanal PHP und JavaScript veröffentlichen, das auf deiner Seite läuft. Gib das nur Leuten, denen du vollständig vertraust.
- **Löschen** entfernt den Kanal mit allen Beiträgen, Dateien und Verbindungen. Den Kanal, den du gerade benutzt, löschst du nur unter **Einstellungen → Gefahrenzone**.
- **Mehrere Kanäle ankreuzen**, um sie auf einmal zu zensieren, die Zensur aufzuheben oder die Code-Erlaubnis zurückzunehmen.

<!-- security -->
## Sicherheit

- **Block public access**: Besucher müssen sich anmelden, um irgendetwas zu sehen.
- **Allowed sites** / **Blockierte Seiten**: eine Erlaubnis- oder Sperrliste für die Föderation. Hat die Erlaubnisliste Einträge, dürfen sich nur diese Hubs verbinden.
- **Allowed** / **Blocked channels** und **email domains**: wer sich verbinden und wer sich registrieren darf.
- **Allowed** / **Blocked embed domains**, **Only allow HTTPS embeds**: von welchen Seiten Medien in Beiträge eingebettet werden dürfen.
- **Trusted directory servers**: Verzeichnisserver, denen dieser Hub vertraut.
- **Send Content Security Policy header** und **Send Transport Security header (HSTS)**: Sicherheits-Header für Browser.
- **Provide cloud root directory** und **Show total disk space in cloud**: was die gemeinsame `/cloud`-Wurzel zeigt.

<!-- features -->
## Funktionen

Optionale Funktionen, die Kanäle unter **Einstellungen → Funktionen** einschalten können. Für
jede kannst du den Standard ändern oder sie sperren (**Vom Administrator gesperrt**), sodass
jeder Kanal dieselbe Einstellung bekommt.

<!-- addons -->
## Addons

Die Plugins im Addon-Verzeichnis des Hubs. Abzeichen zeigen, ob jedes **Installiert** und
**Aktiv** ist. Klick ein Addon an, um es zu installieren oder zu entfernen und seine
**Einstellungen** zu öffnen, falls es welche hat.

<!-- themes -->
## Themes

Die Themes im Theme-Verzeichnis des Hubs. Abzeichen markieren den **Standard**, Themes für
**Mobil**, **Experimentelle** und alle, die mit dieser Hubzilla-Version **Inkompatibel** sind.
Manche Themes haben eigene **Einstellungen**.

<!-- inspect-queue -->
## Warteschlange prüfen

Ausgehende Nachrichten, die noch nicht zugestellt wurden, nach Ziel-Hub gruppiert. Ein paar
sind normal. Ein großer oder wachsender Stapel für einen Hub heißt, dass er ausgefallen ist
oder Zustellungen ablehnt.

Für jeden Hub kannst du **Zustellung an diesen Hub erneut versuchen**, **Warteschlange dieses Hubs leeren**
(seine Nachrichten verwerfen) oder **Hub dauerhaft als offline markieren**, um es nicht weiter
zu versuchen. **Expertenmodus** zeigt jede Nachricht. **Aktualisieren** lädt die Liste neu.

<!-- queueworker -->
## Warteschlangen-Worker

Die Hintergrund-Worker, die Beiträge zustellen und geplante Jobs ausführen.

- **Queue items**: was wartet, nach Befehl aufgeschlüsselt.
- **Max worker threads**: wie viele Worker gleichzeitig laufen dürfen. Mehr heißt schnellere Zustellung, aber ein stärker ausgelasteter Server.
- **Pause before next task**: der Abstand zwischen Jobs. **Auto-adjust pause** stellt ihn automatisch ein.
- **Assume workers dead after**: wie lange es dauert, bis der Job eines hängenden Workers an einen anderen geht.

<!-- profile-fields -->
## Profilfelder

Welche Felder auf den Profil-Bearbeitungsformularen erscheinen. Verschiebe Felder aus
**All available fields** in **Basic Profile Fields** (immer gezeigt) oder **Advanced Profile
Fields** (im vollständigen Formular gezeigt).

**Custom Fields** fügt ein eigenes Feld hinzu, mit einem **Field nickname** (klein geschrieben,
wie `my_custom_field`), einem sichtbaren **Field Name**, **Help text** und einem
**Input type**. Ein Feld mit Auswahlmöglichkeiten braucht außerdem seine **Choices**.

<!-- dbsync -->
## DB-Updates

Die Geschichte der Datenbank-Strukturupdates mit dem Ergebnis jedes einzelnen. Prüfe nach
einem Hubzilla-Upgrade hier, dass jedes Update erfolgreich war.

<!-- logs -->
## Protokolle

Eine Live-Ansicht des Hub-Protokolls, neueste zuerst.

- **Pausieren** / **Fortsetzen** hält die Live-Ansicht an, damit du lesen kannst. Ein Zähler zeigt, wie viele Einträge inzwischen ankamen.
- **Nachrichten durchsuchen…**, die Stufen- und Dateifilter, oder klick einen Request- oder Funktionsnamen an, um nur dessen Einträge zu zeigen. **Filter zurücksetzen** setzt sie zurück.
- Einen Eintrag **Kopieren** oder das ganze Protokoll **Herunterladen**.
- **Einstellungen**: **Debugging** ein- oder ausschalten und **Protokollstufe** und **Protokolldatei** wählen. Solange Debugging aus ist, wird nichts protokolliert. Hohe Stufen lassen die Datei schnell wachsen, also dreh sie zurück, wenn du fertig bist.

<!-- live -->
## Live

Ein optionales Hilfsprogramm, der *Live-Dienst*, durch den Chat, Direktnachrichten
und Benachrichtigungen sofort ankommen statt alle paar Sekunden und mit dem
Wiki-Seiten und Notizen gemeinsam live bearbeitet werden können. Ohne ihn
funktioniert der Hub genau wie bisher.

- Die obere Karte zeigt, ob der Dienst **läuft** und wie viele Personen verbunden sind.
- **Live-Dienst verwenden** schaltet ihn für alle ein. Clients nutzen ihn nur, solange er läuft, und fragen sonst wie gewohnt regelmäßig nach.
- **Live-Funktionen** legt fest, wofür er genutzt wird.
- **Den Dienst betreiben** liefert fertige Einrichtung für deinen Server: einen systemd-Dienst und die Regel für nginx oder Apache. Dafür muss [Bun](https://bun.sh) installiert sein. Der Dienst enthält das Geheimnis des Hubs, halte ihn privat; **Neues Geheimnis** ersetzt es, danach muss der Dienst damit neu gestartet werden.

Bei einer Docker-Installation (solidified-plus) ist der Dienst schon eingerichtet. Installation: siehe Admin-Handbuch, [Live-Dienst](/help/admin/live-sidecar).

<!-- navigation -->
## Navigation

Die Navigation, mit der ein neuer Kanal auf diesem Hub beginnt. Ohne sie bekommen
neue Kanäle die eingebauten Gruppen und die Apps, die der Hub für alle installiert.

1. Richte deine eigene Navigation unter **Einstellungen → Navigation** ein: Gruppen, Reihenfolge, Favoriten, ausgeblendete Apps.
2. Komm hierher zurück und wähle **Meine Navigation kopieren**. **Auch meine hinzugefügten Links kopieren** ist zuerst aus, denn deine Links sind vielleicht nur für dich gedacht.

Die Kopie bleibt, wie sie ist, wenn du deine eigene Navigation später änderst; kopiere sie erneut, um sie zu aktualisieren. **Zurück zur eingebauten Navigation** entfernt sie.

Bestehende Kanäle behalten ihre Navigation. Ihre Inhaber können mit **Auf die Navigation dieses Hubs zurücksetzen** in ihren Einstellungen wechseln. Eine App, die ein Kanal nicht installiert hat, fehlt, bis er sie installiert.
