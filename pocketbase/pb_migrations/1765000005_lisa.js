/// <reference path="../pb_data/types.d.ts" />
// Tabelle für Lisas Sattel-Planer (lisa.<domain>/sattel): ihre Angaben und Fotos liegen auf dem NUC,
// damit sie nicht verloren gehen, wenn der Browser seinen Speicher leert.
//   wer     E-Mail aus der Cloudflare-Anmeldung (im Heimnetz ohne Anmeldung: "heimnetz")
//   art     "planer" (alle Angaben als JSON-Text) oder "foto:<platz>" (ein Bild als Data-URL)
// Kein direkter Zugriff über die allgemeine API: gelesen und geschrieben wird nur über /api/lisa/... (Hook).
migrate((app) => {
  const c = new Collection({
    type: "base",
    name: "lisa_daten",
    listRule: null, viewRule: null, createRule: null, updateRule: null, deleteRule: null,
    fields: [
      { name: "wer", type: "text", required: true, max: 200 },
      { name: "art", type: "text", required: true, max: 40 },
      { name: "inhalt", type: "text", max: 4000000 },
      { name: "stand", type: "number" }, // Zeitstempel des Geräts in Millisekunden, das neuere gewinnt
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_lisa_daten_wa ON lisa_daten (wer, art)"],
  });
  app.save(c);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("lisa_daten"));
});
