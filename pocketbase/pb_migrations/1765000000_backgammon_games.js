/// <reference path="../pb_data/types.d.ts" />
// Tabelle "games": ein Eintrag pro Spiel. k/m = Punkte für Koni/Mondel in diesem Spiel.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const loggedIn = "@request.auth.id != ''";

  const games = new Collection({
    type: "base",
    name: "games",
    listRule: loggedIn,
    viewRule: loggedIn,
    createRule: loggedIn,
    updateRule: null, // nur über die Admin-Oberfläche
    deleteRule: loggedIn, // der Hook erlaubt nur das zuletzt eingetragene Spiel
    fields: [
      { name: "ts", type: "number", required: true, onlyInt: true },
      { name: "k", type: "number", onlyInt: true },
      { name: "m", type: "number", onlyInt: true },
      { name: "loser", type: "select", values: ["K", "M"], maxSelect: 1 },
      { name: "pips", type: "number", onlyInt: true },
      { name: "date_estimated", type: "bool" },
      { name: "source", type: "select", values: ["alte-app", "foto", "hand"], maxSelect: 1 },
      { name: "by", type: "relation", collectionId: users.id, maxSelect: 1 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
    ],
    indexes: ["CREATE INDEX idx_games_ts ON games (ts)"],
  });
  app.save(games);
}, (app) => {
  app.delete(app.findCollectionByNameOrId("games"));
});
