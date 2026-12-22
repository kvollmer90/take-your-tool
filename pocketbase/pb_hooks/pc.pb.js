/// <reference path="../pb_data/types.d.ts" />
// PC-Verwaltung: Endpunkte unter /api/pc/..., nur angemeldet und nur für den Besitzer
// (E-Mail in PC_OWNER_EMAIL, .env). Die Prüfung steht in pc_lib.js und gilt unabhängig von Cloudflare.
// PocketBase schaltet nicht selbst, sondern fragt den Schaltdienst "pcctl" auf dem NUC.

routerAdd("GET", "/api/pc/status", (e) => require(`${__hooks}/pc_lib.js`).status(e), $apis.requireAuth("users"));
// einzige Ausnahme ohne Anmeldung: nur ja/nein, ob gerade geweckt wurde (fragt der PC nach dem Start)
routerAdd("GET", "/api/pc/woken", (e) => require(`${__hooks}/pc_lib.js`).woken(e));
routerAdd("POST", "/api/pc/wake", (e) => require(`${__hooks}/pc_lib.js`).wake(e), $apis.requireAuth("users"));
routerAdd("POST", "/api/pc/shutdown", (e) => require(`${__hooks}/pc_lib.js`).shutdown(e), $apis.requireAuth("users"));
