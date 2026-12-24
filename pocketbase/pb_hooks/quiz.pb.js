/// <reference path="../pb_data/types.d.ts" />
// Quiz: Endpunkte unter /api/quiz/..., alle nur für angemeldete Nutzer.
// PocketBase führt jeden Handler isoliert aus, die Logik liegt deshalb in quiz_lib.js.
//
// Neue Fragen: Datei in pocketbase/import/quiz/ ergänzen oder anlegen, pushen, am NUC scripts/update.sh.
// Format je Zeile: ["Frage", "richtig", "falsch", "falsch", "falsch", "Gut zu wissen (darf fehlen)"]
// Beim Start von PocketBase wird die Bibliothek mit den Dateien abgeglichen (siehe Log: "[quiz] Fragenbibliothek").
// Beim allerersten Start gibt es die Tabellen noch nicht, dann holt der erste Aufruf der Seite den Abgleich nach.

onBootstrap((e) => {
  e.next();
  try {
    require(`${__hooks}/quiz_lib.js`).syncLibrary(e.app);
  } catch (err) {
    console.log("[quiz] Fragenbibliothek konnte nicht geladen werden: " + err);
  }
});

routerAdd("GET", "/api/quiz/home", (e) => require(`${__hooks}/quiz_lib.js`).home(e), $apis.requireAuth("users"));
routerAdd("GET", "/api/quiz/ranking", (e) => require(`${__hooks}/quiz_lib.js`).ranking(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds", (e) => require(`${__hooks}/quiz_lib.js`).create(e), $apis.requireAuth("users"));
routerAdd("GET", "/api/quiz/rounds/{id}", (e) => require(`${__hooks}/quiz_lib.js`).state(e), $apis.requireAuth("users"));
routerAdd("GET", "/api/quiz/rounds/{id}/log", (e) => require(`${__hooks}/quiz_lib.js`).log(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds/{id}/join", (e) => require(`${__hooks}/quiz_lib.js`).join(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds/{id}/start", (e) => require(`${__hooks}/quiz_lib.js`).start(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds/{id}/answer", (e) => require(`${__hooks}/quiz_lib.js`).answer(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds/{id}/advance", (e) => require(`${__hooks}/quiz_lib.js`).advance(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/rounds/{id}/end", (e) => require(`${__hooks}/quiz_lib.js`).end(e), $apis.requireAuth("users"));

// Einladung: Der Besitzer erzeugt einen Link, der Mitspieler wählt darüber sein Passwort (deshalb ohne Anmeldung).
routerAdd("POST", "/api/quiz/invite", (e) => require(`${__hooks}/quiz_lib.js`).invite(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/quiz/invite/check", (e) => require(`${__hooks}/quiz_lib.js`).inviteCheck(e));
routerAdd("POST", "/api/quiz/invite/accept", (e) => require(`${__hooks}/quiz_lib.js`).inviteAccept(e));
