/// <reference path="../pb_data/types.d.ts" />
// Server-Regeln für die Backgammon-App.
// Hinweis: PocketBase führt jeden Handler isoliert aus. Gemeinsamer Code liegt deshalb in backgammon_lib.js und wird per require() geladen.

// Neues Spiel: Der Server setzt Zeit, Urheber und die Punkte aus Verlierer + Augen. Der Browser schickt nur loser, pips, source.
onRecordCreateRequest((e) => {
  const loser = e.record.get("loser");
  const pips = e.record.getInt("pips");
  if (loser !== "K" && loser !== "M") throw new BadRequestError("Verlierer fehlt.");
  if (Math.abs(pips) > 999) throw new BadRequestError("Augenzahl ist unplausibel.");
  const src = e.record.get("source");
  if (src !== "foto" && src !== "hand") e.record.set("source", "hand");

  e.record.set("ts", Date.now());
  e.record.set("k", loser === "K" ? pips : 0);
  e.record.set("m", loser === "M" ? pips : 0);
  e.record.set("date_estimated", false);
  if (e.auth) e.record.set("by", e.auth.id);
  e.next();
}, "games");

// Löschen: nur das zuletzt eingetragene Spiel, und nie ein Spiel aus der alten App.
onRecordDeleteRequest((e) => {
  const last = e.app.findRecordsByFilter("games", "", "-ts", 1, 0);
  if (!last.length || last[0].id !== e.record.id) {
    throw new BadRequestError("Nur das zuletzt eingetragene Spiel kann gelöscht werden.");
  }
  if (e.record.get("source") === "alte-app") {
    throw new BadRequestError("Spiele aus der alten App werden nicht gelöscht.");
  }
  e.next();
}, "games");

// Fotoauswertung über die Claude-API. Der Schlüssel bleibt auf dem Server.
// Erwartet JSON: { image: "<base64 ohne data:-Präfix>", mediaType: "image/jpeg", seat: "K" | "M" }
routerAdd("POST", "/api/backgammon/analyze", (e) => {
  const lib = require(`${__hooks}/backgammon_lib.js`);
  const body = e.requestInfo().body || {};
  const seat = body.seat === "M" ? "M" : "K";
  const image = String(body.image || "");
  const mediaType = ["image/jpeg", "image/png", "image/webp"].includes(body.mediaType) ? body.mediaType : "image/jpeg";
  if (image.length < 1000) return e.json(400, { code: "no_image", message: "Kein Foto erhalten." });

  const key = $os.getenv("ANTHROPIC_API_KEY");
  if (!key) return e.json(503, { code: "no_key", message: "Auf dem Server ist kein Claude-API-Schlüssel hinterlegt." });

  const res = $http.send({
    url: "https://api.anthropic.com/v1/messages",
    method: "POST",
    timeout: 180,
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2026-10-21",
      "anthropic-beta": "server-side-fallback-2026-07-01",
    },
    body: JSON.stringify(lib.request(image, mediaType, seat)),
  });

  if (res.statusCode === 429 || res.statusCode === 529) return e.json(429, { code: "rate_limited" });
  if (res.statusCode !== 200) {
    console.log("[backgammon] Claude-API Fehler", res.statusCode, toString(res.body).slice(0, 500));
    return e.json(502, { code: "upstream", status: res.statusCode });
  }

  const msg = res.json;
  if (msg.stop_reason === "refusal") return e.json(422, { code: "refused" });
  const text = (msg.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");

  let out;
  try { out = lib.evaluate(JSON.parse(text)); } catch (err) { return e.json(422, { code: "invalid_json" }); }
  return e.json(200, out);
}, $apis.requireAuth("users"), $apis.bodyLimit(15 << 20));
