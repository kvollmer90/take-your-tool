/// <reference path="../pb_data/types.d.ts" />
// Einmaliger Import aller Spiele aus import/backgammon-daten.json.
// Läuft nur, wenn die Tabelle noch leer ist, und prüft die Summe gegen den gespeicherten Stand.
migrate((app) => {
  const col = app.findCollectionByNameOrId("games");
  if (app.countRecords("games") > 0) {
    console.log("[backgammon] games ist nicht leer, Import übersprungen");
    return;
  }

  const file = $os.getenv("BG_IMPORT_FILE") || "/pb/import/backgammon-daten.json";
  const data = JSON.parse(toString($os.readFile(file)));
  let sumK = data.start.K, sumM = data.start.M;

  app.runInTransaction((txApp) => {
    for (const g of data.games) {
      const r = new Record(col);
      r.set("ts", g.ts);
      r.set("k", g.k);
      r.set("m", g.m);
      if (g.loser) r.set("loser", g.loser);
      if (g.pips != null) r.set("pips", g.pips);
      r.set("date_estimated", !!g.date_estimated);
      r.set("source", g.source);
      txApp.save(r);
      sumK += g.k;
      sumM += g.m;
    }
  });

  const want = Object.keys(data).find((k) => k.startsWith("stand_"));
  if (want && (data[want].K !== sumK || data[want].M !== sumM)) {
    throw new Error(`Summenprüfung fehlgeschlagen: ${sumK}/${sumM} statt ${data[want].K}/${data[want].M}`);
  }
  console.log(`[backgammon] ${data.games.length} Spiele importiert, Stand Koni ${sumK}, Mondel ${sumM}`);
}, (app) => {
  app.db().newQuery("DELETE FROM games").execute();
});
