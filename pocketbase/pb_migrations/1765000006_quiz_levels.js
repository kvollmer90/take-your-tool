/// <reference path="../pb_data/types.d.ts" />
// Quiz: fünf Schwierigkeitsstufen.
//   quiz_questions.level  1 Leicht, 2 Mittel, 3 Schwer, 4 Sehr schwer, 5 Experte (kommt aus den Dateien in import/quiz)
//   quiz_rounds.levels    die für ein Spiel gewählten Stufen, leer = alle
migrate((app) => {
  const q = app.findCollectionByNameOrId("quiz_questions");
  q.fields.add(new NumberField({ name: "level", onlyInt: true }));
  app.save(q);
  const r = app.findCollectionByNameOrId("quiz_rounds");
  r.fields.add(new JSONField({ name: "levels", maxSize: 200 }));
  app.save(r);
}, (app) => {
  const q = app.findCollectionByNameOrId("quiz_questions");
  q.fields.removeByName("level");
  app.save(q);
  const r = app.findCollectionByNameOrId("quiz_rounds");
  r.fields.removeByName("levels");
  app.save(r);
});
