/// <reference path="../pb_data/types.d.ts" />
// Keine Selbst-Registrierung: Konten legt nur der Admin an (Admin-Oberfläche → users → New record).
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = null;
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = "";
  app.save(users);
});
