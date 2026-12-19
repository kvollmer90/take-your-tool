/// <reference path="../pb_data/types.d.ts" />
// Tabellen für das Depot. Es gibt keine Verbindung zu einer Bank: alles wird von Hand eingetragen.
//   depot_assets  Wertpapiere eines Nutzers (ISIN, Name, Nummer bei Lang & Schwarz für den Kursabruf)
//   depot_tx      Buchungen: Käufe und Verkäufe mit Datum, Stück und Kurs, dazu Dividenden, Steuern
//                 und Bewegungen auf dem Verrechnungskonto (Einzahlung, Auszahlung, Zinsen), die ohne Wertpapier sind
//   depot_plans   Sparpläne; der Server trägt die fälligen Käufe selbst als depot_tx ein
// Depotdaten sind privat: jeder sieht und ändert nur seine eigenen Zeilen (owner = angemeldeter Nutzer).
// Wertpapiere werden nur über /api/depot/assets angelegt (Hook), damit ISIN und Kursnummer zusammenpassen.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const own = "@request.auth.id != '' && owner = @request.auth.id";
  const keepOwner = " && @request.body.owner:isset = false";
  const DATE = "^\\d{4}-\\d{2}-\\d{2}$";

  const assets = new Collection({
    type: "base",
    name: "depot_assets",
    listRule: own,
    viewRule: own,
    createRule: null,
    updateRule: own + keepOwner + " && @request.body.isin:isset = false && @request.body.ls_id:isset = false",
    deleteRule: own,
    fields: [
      { name: "owner", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "isin", type: "text", required: true, max: 12 },
      { name: "wkn", type: "text", max: 12 },
      { name: "name", type: "text", required: true, max: 120 },
      { name: "kind", type: "text", max: 40 }, // Aktie, ETF ...
      { name: "ls_id", type: "number", onlyInt: true }, // instrumentId bei Lang & Schwarz, 0 = dort nicht (mehr) gelistet, kein Kurs
      { name: "ter", type: "number", min: 0, max: 10 }, // laufende Kosten in % pro Jahr (nur Anzeige)
      { name: "dist", type: "select", values: ["acc", "dist"], maxSelect: 1 }, // thesaurierend / ausschüttend
      { name: "created", type: "autodate", onCreate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_depot_assets_oi ON depot_assets (owner, isin)"],
  });
  app.save(assets);

  const plans = new Collection({
    type: "base",
    name: "depot_plans",
    listRule: own,
    viewRule: own,
    createRule: own + " && asset.owner = @request.auth.id",
    updateRule: own + keepOwner + " && @request.body.asset:isset = false",
    deleteRule: own,
    fields: [
      { name: "owner", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "asset", type: "relation", collectionId: assets.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "amount", type: "number", required: true, min: 1, max: 1000000 }, // Euro je Ausführung
      // weekly = alle 7 Tage, biweekly = alle 14 Tage, twice = am 2. und 16. jedes Monats, monthly, quarterly
      { name: "interval", type: "select", values: ["weekly", "biweekly", "twice", "monthly", "quarterly"], maxSelect: 1, required: true },
      { name: "start", type: "text", required: true, pattern: DATE }, // erste Ausführung
      { name: "end", type: "text", pattern: DATE }, // letzte Ausführung, leer = läuft weiter
      { name: "active", type: "bool" },
      { name: "done_until", type: "text", pattern: DATE }, // bis zu diesem Tag sind die Käufe eingetragen
      { name: "created", type: "autodate", onCreate: true },
    ],
  });
  app.save(plans);

  const tx = new Collection({
    type: "base",
    name: "depot_tx",
    listRule: own,
    viewRule: own,
    createRule: own + " && (asset = '' || asset.owner = @request.auth.id)",
    updateRule: own + keepOwner + " && @request.body.asset:isset = false",
    deleteRule: own,
    fields: [
      { name: "owner", type: "relation", collectionId: users.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "asset", type: "relation", collectionId: assets.id, maxSelect: 1, cascadeDelete: true }, // leer bei Kontobewegungen
      { name: "date", type: "text", required: true, pattern: DATE },
      // buy/sell = Kauf/Verkauf, div = Dividende oder Ausschüttung, tax = reine Steuerbuchung (Vorabpauschale, Korrektur),
      // deposit/withdraw = Ein-/Auszahlung, interest = Zinsen, bonus = Prämie, other = sonstige Kontobewegung
      { name: "type", type: "select", values: ["buy", "sell", "div", "tax", "deposit", "withdraw", "interest", "bonus", "other"], maxSelect: 1, required: true },
      { name: "qty", type: "number", min: 0 }, // Stück, auch Bruchteile (nur Kauf/Verkauf)
      { name: "price", type: "number", min: 0 }, // Euro je Stück
      { name: "amount", type: "number" }, // was auf dem Konto ankommt (+) oder abgeht (−), vor Gebühr und Steuer
      { name: "fee", type: "number", min: 0 }, // Gebühr in Euro
      { name: "tax", type: "number" }, // gezahlte Steuer in Euro, negativ = Erstattung
      { name: "ext_id", type: "text", max: 80 }, // Kennung aus dem Export der Bank, verhindert doppeltes Einlesen
      { name: "plan", type: "relation", collectionId: plans.id, maxSelect: 1 }, // gesetzt, wenn der Sparplan den Kauf eingetragen hat
      { name: "note", type: "text", max: 200 },
      { name: "created", type: "autodate", onCreate: true },
    ],
    indexes: [
      "CREATE INDEX idx_depot_tx_owner ON depot_tx (owner, date)",
      // je Sparplan und Tag nur ein Kauf, auch wenn zwei Aufrufe gleichzeitig laufen
      "CREATE UNIQUE INDEX idx_depot_tx_plan ON depot_tx (plan, date) WHERE plan != ''",
      "CREATE UNIQUE INDEX idx_depot_tx_ext ON depot_tx (owner, ext_id) WHERE ext_id != ''",
    ],
  });
  app.save(tx);
}, (app) => {
  for (const name of ["depot_tx", "depot_plans", "depot_assets"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
