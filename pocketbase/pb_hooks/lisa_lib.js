/// <reference path="../pb_data/types.d.ts" />
// Logik für /api/lisa/... Jeder sieht und ändert nur die eigenen Zeilen.
// "Eigen" heißt: gleiche E-Mail in der Cloudflare-Anmeldung. Cloudflare setzt die Kopfzeile selbst,
// von außen lässt sie sich nicht fälschen. Im Heimnetz gibt es keine Anmeldung, dort gilt "heimnetz".
const PLAETZE = ["links", "rechts", "ruecken", "widerrist", "vorne", "sattel", "schweiss"];
const MAX_PLANER = 200000, MAX_FOTO = 3500000;

function wer(e) {
  // Die Kopfzeile zählt nur auf lisa.<domain>: Diese Adresse liegt sicher hinter der Cloudflare-Anmeldung.
  if (String(e.request.host || "").toLowerCase().indexOf("lisa.") !== 0) return "heimnetz";
  const m = String(e.request.header.get("Cf-Access-Authenticated-User-Email") || "").trim().toLowerCase();
  return m && m.length <= 200 ? m : "heimnetz";
}
function finde(e, art) {
  try { return e.app.findFirstRecordByFilter("lisa_daten", "wer = {:w} && art = {:a}", { w: wer(e), a: art }); } catch (_) { return null; }
}
function setze(e, art, inhalt, stand) {
  let r = finde(e, art);
  if (!r) { r = new Record(e.app.findCollectionByNameOrId("lisa_daten")); r.set("wer", wer(e)); r.set("art", art); }
  r.set("inhalt", inhalt); r.set("stand", stand || 0);
  e.app.save(r);
}
function platz(e) {
  const p = e.request.pathValue("platz");
  if (PLAETZE.indexOf(p) < 0) throw new BadRequestError("Unbekannter Fotoplatz.");
  return p;
}

module.exports = {
  // Angaben und die Liste der vorhandenen Fotos (die Bilder selbst einzeln über /foto/<platz>)
  lesen(e) {
    const rows = e.app.findRecordsByFilter("lisa_daten", "wer = {:w}", "", 50, 0, { w: wer(e) });
    let planer = null, stand = 0; const fotos = [];
    rows.forEach((r) => {
      const a = r.getString("art");
      if (a === "planer") { try { planer = JSON.parse(r.getString("inhalt")); } catch (_) {} stand = r.getInt("stand"); }
      else if (a.indexOf("foto:") === 0) fotos.push(a.slice(5));
    });
    return e.json(200, { planer: planer, stand: stand, fotos: fotos });
  },
  schreiben(e) {
    const b = e.requestInfo().body || {};
    if (!b.planer || typeof b.planer !== "object") throw new BadRequestError("Angaben fehlen.");
    const txt = JSON.stringify(b.planer);
    if (txt.length > MAX_PLANER) throw new BadRequestError("Zu viele Angaben.");
    setze(e, "planer", txt, Number(b.stand) || 0);
    return e.json(200, { ok: true });
  },
  allesLoeschen(e) {
    const rows = e.app.findRecordsByFilter("lisa_daten", "wer = {:w}", "", 50, 0, { w: wer(e) });
    rows.forEach((r) => e.app.delete(r));
    return e.json(200, { ok: true, geloescht: rows.length });
  },
  fotoLesen(e) {
    const r = finde(e, "foto:" + platz(e));
    if (!r) throw new NotFoundError("Kein Foto.");
    return e.json(200, { bild: r.getString("inhalt") });
  },
  fotoSchreiben(e) {
    const p = platz(e), b = e.requestInfo().body || {}, bild = String(b.bild || "");
    if (bild.indexOf("data:image/jpeg;base64,") !== 0) throw new BadRequestError("Nur JPEG-Bilder.");
    if (bild.length > MAX_FOTO) throw new BadRequestError("Das Bild ist zu groß.");
    setze(e, "foto:" + p, bild, Date.now());
    return e.json(200, { ok: true });
  },
  fotoLoeschen(e) {
    const r = finde(e, "foto:" + platz(e));
    if (r) e.app.delete(r);
    return e.json(200, { ok: true });
  },
};
