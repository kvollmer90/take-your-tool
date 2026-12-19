/// <reference path="../pb_data/types.d.ts" />
// Depot: Endpunkte unter /api/depot/..., alle nur für angemeldete Nutzer.
// Positionen, Käufe und Sparpläne liest und schreibt die Seite direkt über die Tabellen
// (Regeln: nur die eigenen Zeilen). Hier liegt, was den Server braucht: Kurse holen und Sparpläne ausführen.
// PocketBase führt jeden Handler isoliert aus, die Logik liegt deshalb in depot_lib.js.

routerAdd("GET", "/api/depot/search", (e) => require(`${__hooks}/depot_lib.js`).search(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/depot/assets", (e) => require(`${__hooks}/depot_lib.js`).addAsset(e), $apis.requireAuth("users"));
routerAdd("GET", "/api/depot/overview", (e) => require(`${__hooks}/depot_lib.js`).overview(e), $apis.requireAuth("users"));
routerAdd("GET", "/api/depot/intraday", (e) => require(`${__hooks}/depot_lib.js`).intraday(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/depot/import", (e) => require(`${__hooks}/depot_lib.js`).importRows(e), $apis.requireAuth("users"));
