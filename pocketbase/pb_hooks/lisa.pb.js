/// <reference path="../pb_data/types.d.ts" />
// Lisas Sattel-Planer: Angaben und Fotos auf dem NUC ablegen. Endpunkte unter /api/lisa/...
// Kein PocketBase-Konto nötig: Wer es ist, sagt die Cloudflare-Anmeldung (siehe lisa_lib.js).
routerAdd("GET", "/api/lisa/daten", (e) => require(`${__hooks}/lisa_lib.js`).lesen(e));
routerAdd("PUT", "/api/lisa/daten", (e) => require(`${__hooks}/lisa_lib.js`).schreiben(e));
routerAdd("DELETE", "/api/lisa/daten", (e) => require(`${__hooks}/lisa_lib.js`).allesLoeschen(e));
routerAdd("GET", "/api/lisa/foto/{platz}", (e) => require(`${__hooks}/lisa_lib.js`).fotoLesen(e));
routerAdd("PUT", "/api/lisa/foto/{platz}", (e) => require(`${__hooks}/lisa_lib.js`).fotoSchreiben(e));
routerAdd("DELETE", "/api/lisa/foto/{platz}", (e) => require(`${__hooks}/lisa_lib.js`).fotoLoeschen(e));
