/// <reference path="../pb_data/types.d.ts" />
// Gemeinsamer Code für das Quiz. Wird von quiz.pb.js per require() geladen.
//
// Ablauf einer Runde: lobby -> question -> reveal -> question -> ... -> done
// Der Server wählt die Fragen, mischt die Antworten, misst die Zeit und vergibt die Punkte.
// Der Browser bekommt die Lösung erst mit der Auflösung.

const STALE_MS = 24 * 3600e3; // unfertige Runden werden nach einem Tag aufgeräumt
const OPEN_MS = 6 * 3600e3; // so lange erscheint eine offene Runde auf der Startseite
const REVEAL_WAIT_MS = 20e3; // danach darf jeder Mitspieler weiterschalten, nicht nur der Gastgeber
const COUNTS = [5, 10, 15, 20];
const SECS = [10, 15, 20, 30];

function jget(rec, field, fallback) {
  try {
    const v = JSON.parse(rec.getString(field));
    return v == null ? fallback : v;
  } catch (_) {
    return fallback;
  }
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
}

function list(goSlice) {
  const out = [];
  for (let i = 0; i < goSlice.length; i++) out.push(goSlice[i]);
  return out;
}

function userName(auth) {
  const n = String(auth.getString("name") || "").trim();
  if (n) return n.slice(0, 40);
  return String(auth.getString("email") || "Gast").split("@")[0].slice(0, 40);
}

function findRound(app, id) {
  try {
    return app.findRecordById("quiz_rounds", id);
  } catch (_) {
    return null;
  }
}

function playersOf(app, roundId) {
  return list(app.findRecordsByFilter("quiz_players", "round = {:r}", "-score,name", 0, 0, { r: roundId }));
}

function playerOf(app, roundId, userId) {
  const r = app.findRecordsByFilter("quiz_players", "round = {:r} && user = {:u}", "", 1, 0, { r: roundId, u: userId });
  return r.length ? r[0] : null;
}

function publicRound(r) {
  return {
    id: r.id,
    mode: r.getString("mode"),
    host: r.getString("host"),
    host_name: r.getString("host_name"),
    cats: jget(r, "cats", []),
    count: r.getInt("count"),
    secs: r.getInt("secs"),
    state: r.getString("state"),
    idx: r.getInt("idx"),
    q: jget(r, "q", null),
    q_start: r.getInt("q_start"),
    q_ends: r.getInt("q_ends"),
    reveal_at: r.getInt("reveal_at"),
    ts: r.getInt("ts"),
    ended: r.getInt("ended"),
  };
}

function publicPlayer(p) {
  return {
    user: p.getString("user"),
    name: p.getString("name"),
    score: p.getInt("score"),
    hits: p.getInt("hits"),
    asked: p.getInt("asked"),
    answered: p.getBool("answered"),
    last: p.getInt("last"),
    pick: p.getInt("pick"),
    won: p.getBool("won"),
  };
}

// Zufällige Fragen aus den gewählten Kategorien. Fragen, die einer der Spieler schon hatte, kommen zuletzt dran.
function pickQuestions(app, cats, n, userIds) {
  const rows = arrayOf(new DynamicModel({ id: "", cat: "" }));
  app.db().newQuery("SELECT id, cat FROM quiz_questions WHERE active = 1").all(rows);
  const want = {};
  for (const c of cats) want[c] = true;
  const pool = [];
  for (let i = 0; i < rows.length; i++) {
    if (!cats.length || want[rows[i].cat]) pool.push(rows[i].id);
  }

  const seen = {};
  if (userIds.length) {
    const params = {};
    const marks = userIds.map((u, i) => {
      params["u" + i] = u;
      return "{:u" + i + "}";
    });
    const s = arrayOf(new DynamicModel({ question: "" }));
    app.db().newQuery("SELECT DISTINCT question FROM quiz_answers WHERE user IN (" + marks.join(",") + ")").bind(params).all(s);
    for (let i = 0; i < s.length; i++) seen[s[i].question] = true;
  }

  shuffle(pool);
  const fresh = pool.filter((id) => !seen[id]);
  const old = pool.filter((id) => seen[id]);
  return fresh.concat(old).slice(0, n);
}

function startQuestion(app, round, idx) {
  const qids = jget(round, "qids", []);
  let q = null;
  if (idx < qids.length) {
    try {
      q = app.findRecordById("quiz_questions", qids[idx]);
    } catch (_) {}
  }
  if (!q) return finish(app, round, idx);

  const players = playersOf(app, round.id);
  for (const p of players) {
    if (p.getBool("answered")) {
      p.set("answered", false);
      app.save(p);
    }
  }

  const ans = jget(q, "answers", []);
  const order = shuffle([0, 1, 2, 3]);
  const now = Date.now();
  round.set("idx", idx);
  round.set("state", "question");
  round.set("q", { cat: q.getString("cat"), text: q.getString("text"), answers: order.map((i) => String(ans[i])) });
  round.set("sol", order.indexOf(0));
  round.set("q_start", now);
  round.set("q_ends", now + round.getInt("secs") * 1000);
  app.save(round);
}

// Auflösung: Punkte gutschreiben und die Lösung freigeben.
function reveal(app, round) {
  const idx = round.getInt("idx");
  const answers = list(app.findRecordsByFilter("quiz_answers", "round = {:r} && idx = {:i}", "", 0, 0, { r: round.id, i: idx }));
  const by = {};
  const dist = [0, 0, 0, 0];
  for (const a of answers) {
    by[a.getString("user")] = a;
    const c = a.getInt("choice");
    if (c >= 0 && c < 4) dist[c]++;
  }
  for (const p of playersOf(app, round.id)) {
    const a = by[p.getString("user")];
    p.set("last", a ? a.getInt("points") : 0);
    p.set("pick", a ? a.getInt("choice") : -1);
    if (a) {
      p.set("score", p.getInt("score") + a.getInt("points"));
      if (a.getBool("ok")) p.set("hits", p.getInt("hits") + 1);
    }
    app.save(p);
  }
  const q = jget(round, "q", {});
  q.correct = round.getInt("sol");
  q.dist = dist;
  round.set("q", q);
  round.set("state", "reveal");
  round.set("reveal_at", Date.now());
  app.save(round);
}

// Runde beenden. asked = Zahl der gespielten Fragen.
function finish(app, round, asked) {
  const players = playersOf(app, round.id);
  let best = 0;
  for (const p of players) best = Math.max(best, p.getInt("score"));
  const live = round.getString("mode") === "live" && players.length > 1;
  for (const p of players) {
    p.set("asked", asked);
    p.set("answered", false);
    p.set("won", live && asked > 0 && best > 0 && p.getInt("score") === best);
    app.save(p);
  }
  round.set("state", "done");
  round.set("ended", Date.now());
  app.save(round);
}

function cleanup(app) {
  const old = list(app.findRecordsByFilter("quiz_rounds", "state != 'done' && ts < {:t}", "", 50, 0, { t: Date.now() - STALE_MS }));
  for (const r of old) app.delete(r);
}

function stateOf(app, round, userId) {
  const players = playersOf(app, round.id).map(publicPlayer);
  let choice = null;
  if (round.getString("state") === "question" || round.getString("state") === "reveal") {
    const a = app.findRecordsByFilter("quiz_answers", "round = {:r} && user = {:u} && idx = {:i}", "", 1, 0, {
      r: round.id, u: userId, i: round.getInt("idx"),
    });
    if (a.length) choice = a[0].getInt("choice");
  }
  return { now: Date.now(), round: publicRound(round), players: players, me: { id: userId, choice: choice } };
}

// ---------- Endpunkte ----------

function home(e) {
  const app = e.app;
  const cats = arrayOf(new DynamicModel({ cat: "", n: 0 }));
  app.db().newQuery("SELECT cat, count(*) AS n FROM quiz_questions WHERE active = 1 GROUP BY cat ORDER BY cat").all(cats);
  if (!cats.length) {
    // Beim allerersten Start läuft der Abgleich, bevor die Tabellen angelegt sind. Dann hier nachholen.
    try {
      syncLibrary(app);
      app.db().newQuery("SELECT cat, count(*) AS n FROM quiz_questions WHERE active = 1 GROUP BY cat ORDER BY cat").all(cats);
    } catch (err) {
      console.log("[quiz] Fragenbibliothek konnte nicht geladen werden: " + err);
    }
  }
  const outCats = [];
  for (let i = 0; i < cats.length; i++) outCats.push({ name: cats[i].cat, n: cats[i].n });

  const since = Date.now() - OPEN_MS;
  const open = list(app.findRecordsByFilter("quiz_rounds", "mode = 'live' && state != 'done' && ts > {:t}", "-ts", 20, 0, { t: since }));
  const outOpen = open.map((r) => {
    const ps = playersOf(app, r.id);
    return {
      id: r.id, host_name: r.getString("host_name"), state: r.getString("state"), idx: r.getInt("idx"),
      count: r.getInt("count"), players: ps.map((p) => p.getString("name")),
      joined: ps.some((p) => p.getString("user") === e.auth.id),
    };
  });

  const mine = app.findRecordsByFilter("quiz_rounds", "mode = 'solo' && state != 'done' && host = {:u} && ts > {:t}", "-ts", 1, 0, { u: e.auth.id, t: since });
  const resume = mine.length ? { id: mine[0].id, idx: mine[0].getInt("idx"), count: mine[0].getInt("count") } : null;

  return e.json(200, { cats: outCats, open: outOpen, resume: resume, counts: COUNTS, secs: SECS });
}

function create(e) {
  const app = e.app;
  const body = e.requestInfo().body || {};
  const mode = body.mode === "solo" ? "solo" : "live";
  const count = COUNTS.indexOf(Number(body.count)) >= 0 ? Number(body.count) : 10;
  const secs = SECS.indexOf(Number(body.secs)) >= 0 ? Number(body.secs) : 20;
  const cats = Array.isArray(body.cats) ? body.cats.slice(0, 40).map((c) => String(c).slice(0, 60)) : [];

  let id = null;
  let fail = null;
  app.runInTransaction((tx) => {
    cleanup(tx);
    if (!pickQuestions(tx, cats, 1, []).length) {
      fail = "In den gewählten Kategorien gibt es keine Fragen.";
      return;
    }
    const round = new Record(tx.findCollectionByNameOrId("quiz_rounds"));
    round.set("mode", mode);
    round.set("host", e.auth.id);
    round.set("host_name", userName(e.auth));
    round.set("cats", cats);
    round.set("count", count);
    round.set("secs", secs);
    round.set("state", "lobby");
    round.set("ts", Date.now());
    tx.save(round);

    const p = new Record(tx.findCollectionByNameOrId("quiz_players"));
    p.set("round", round.id);
    p.set("user", e.auth.id);
    p.set("name", userName(e.auth));
    p.set("pick", -1);
    tx.save(p);

    if (mode === "solo") {
      round.set("qids", pickQuestions(tx, cats, count, [e.auth.id]));
      round.set("count", jget(round, "qids", []).length);
      startQuestion(tx, round, 0);
    }
    id = round.id;
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

function join(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  let fail = null;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { fail = "Diese Runde gibt es nicht mehr."; return; }
    if (round.getString("mode") !== "live") { fail = "Das ist eine Solo-Runde."; return; }
    if (round.getString("state") === "done") { fail = "Die Runde ist schon vorbei."; return; }
    if (playerOf(tx, id, e.auth.id)) return;
    const p = new Record(tx.findCollectionByNameOrId("quiz_players"));
    p.set("round", id);
    p.set("user", e.auth.id);
    p.set("name", userName(e.auth));
    p.set("pick", -1);
    tx.save(p);
    // Realtime-Anstoß für alle, die die Runde offen haben
    tx.save(round);
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

function start(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  let fail = null;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { fail = "Diese Runde gibt es nicht mehr."; return; }
    if (round.getString("host") !== e.auth.id) { fail = "Nur der Gastgeber kann starten."; return; }
    if (round.getString("state") !== "lobby") return;
    const users = playersOf(tx, id).map((p) => p.getString("user"));
    const qids = pickQuestions(tx, jget(round, "cats", []), round.getInt("count"), users);
    if (!qids.length) { fail = "In den gewählten Kategorien gibt es keine Fragen."; return; }
    round.set("qids", qids);
    round.set("count", qids.length);
    startQuestion(tx, round, 0);
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

function answer(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  const body = e.requestInfo().body || {};
  const choice = Number(body.choice);
  const idx = Number(body.idx);
  if ([0, 1, 2, 3].indexOf(choice) < 0) throw new BadRequestError("Antwort fehlt.");
  let fail = null;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { fail = "Diese Runde gibt es nicht mehr."; return; }
    const now = Date.now();
    const ends = round.getInt("q_ends");
    const begin = round.getInt("q_start");
    if (round.getString("state") !== "question" || round.getInt("idx") !== idx || now > ends + 1500) {
      fail = "Die Zeit für diese Frage ist vorbei.";
      return;
    }
    const p = playerOf(tx, id, e.auth.id);
    if (!p) { fail = "Du spielst in dieser Runde nicht mit."; return; }
    if (p.getBool("answered")) { fail = "Du hast schon geantwortet."; return; }

    // Punkte: 500 für richtig, dazu bis zu 500 für Tempo
    const ok = choice === round.getInt("sol");
    const total = Math.max(1, ends - begin);
    const left = Math.max(0, Math.min(total, ends - now));
    const qids = jget(round, "qids", []);

    const a = new Record(tx.findCollectionByNameOrId("quiz_answers"));
    a.set("round", id);
    a.set("user", e.auth.id);
    a.set("question", qids[idx] || "");
    a.set("idx", idx);
    a.set("choice", choice);
    a.set("ok", ok);
    a.set("points", ok ? 500 + Math.round((500 * left) / total) : 0);
    a.set("ms", Math.max(0, now - begin));
    tx.save(a);

    p.set("answered", true);
    tx.save(p);

    // Haben alle geantwortet, wird sofort aufgelöst
    if (playersOf(tx, id).every((x) => x.getBool("answered"))) reveal(tx, round);
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

// Weiterschalten. Der Browser nennt den Stand, den er gerade sieht. Passt er nicht mehr, passiert nichts.
function advance(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  const body = e.requestInfo().body || {};
  let fail = null;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { fail = "Diese Runde gibt es nicht mehr."; return; }
    const state = round.getString("state");
    const idx = round.getInt("idx");
    if (state !== body.state || idx !== Number(body.idx)) return;
    if (!playerOf(tx, id, e.auth.id)) { fail = "Du spielst in dieser Runde nicht mit."; return; }
    const host = round.getString("host") === e.auth.id;
    const now = Date.now();
    if (state === "question") {
      if (now >= round.getInt("q_ends") - 300) reveal(tx, round);
    } else if (state === "reveal") {
      if (host || now > round.getInt("reveal_at") + REVEAL_WAIT_MS) startQuestion(tx, round, idx + 1);
    }
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

// Gastgeber beendet die Runde vorzeitig. In der Lobby wird sie gelöscht.
function end(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  let fail = null;
  let gone = false;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { gone = true; return; }
    if (round.getString("host") !== e.auth.id) { fail = "Nur der Gastgeber kann die Runde beenden."; return; }
    const state = round.getString("state");
    if (state === "done") return;
    const asked = state === "reveal" ? round.getInt("idx") + 1 : round.getInt("idx");
    if (state === "lobby" || asked === 0) {
      tx.delete(round);
      gone = true;
      return;
    }
    finish(tx, round, asked);
  });
  if (fail) throw new BadRequestError(fail);
  if (gone) return e.json(200, { gone: true });
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

function state(e) {
  const round = findRound(e.app, e.request.pathValue("id"));
  if (!round) throw new NotFoundError("Diese Runde gibt es nicht mehr.");
  return e.json(200, stateOf(e.app, round, e.auth.id));
}

// Gesamtrangliste über alle beendeten Runden und die letzten Runden.
function ranking(e) {
  const app = e.app;
  const mode = e.request.url.query().get("mode");
  const where = mode === "live" || mode === "solo" ? " AND r.mode = {:m}" : "";
  const rows = arrayOf(new DynamicModel({ user: "", name: "", score: 0, hits: 0, asked: 0, rounds: 0, wins: 0 }));
  app.db().newQuery(
    "SELECT p.user AS user, coalesce(nullif(u.name, ''), max(p.name)) AS name, sum(p.score) AS score, sum(p.hits) AS hits, " +
    "sum(p.asked) AS asked, count(*) AS rounds, sum(p.won) AS wins " +
    "FROM quiz_players p JOIN quiz_rounds r ON r.id = p.round LEFT JOIN users u ON u.id = p.user " +
    "WHERE r.state = 'done' AND p.asked > 0" + where + " GROUP BY p.user ORDER BY score DESC, hits DESC"
  ).bind({ m: mode || "" }).all(rows);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    out.push({ user: r.user, name: r.name, score: r.score, hits: r.hits, asked: r.asked, rounds: r.rounds, wins: r.wins });
  }

  const filter = "state = 'done'" + (where ? " && mode = {:m}" : "");
  const recent = list(app.findRecordsByFilter("quiz_rounds", filter, "-ended", 12, 0, { m: mode || "" })).map((r) => ({
    id: r.id, mode: r.getString("mode"), ended: r.getInt("ended"), host_name: r.getString("host_name"),
    players: playersOf(app, r.id).slice(0, 4).map((p) => ({ name: p.getString("name"), score: p.getInt("score"), won: p.getBool("won"), asked: p.getInt("asked") })),
  }));
  return e.json(200, { rows: out, recent: recent });
}

// ---------- Fragenbibliothek ----------
// Gleicht die Tabelle quiz_questions mit den Dateien in pocketbase/import/quiz/*.json ab.
// Format je Datei: { "cat": "Geografie", "q": [["Frage", "richtig", "falsch", "falsch", "falsch"], ...] }
// Neue Fragen kommen dazu, geänderte werden angepasst, entfernte werden abgeschaltet (nie gelöscht).
function syncLibrary(app) {
  const dir = $os.getenv("QUIZ_IMPORT_DIR") || `${__hooks}/../import/quiz`;
  const want = {};
  let files = 0;
  const entries = $os.readDir(dir);
  for (let i = 0; i < entries.length; i++) {
    const name = entries[i].name();
    if (!/\.json$/.test(name)) continue;
    let data;
    try {
      data = JSON.parse(toString($os.readFile(dir + "/" + name)));
    } catch (err) {
      console.log("[quiz] Datei " + name + " ist kein gültiges JSON und wird übersprungen: " + err);
      continue;
    }
    files++;
    const cat = String(data.cat || name.replace(/\.json$/, ""));
    for (const row of data.q || []) {
      if (!Array.isArray(row) || row.length !== 5) {
        console.log("[quiz] " + name + ": Frage braucht genau 5 Einträge (Frage + 4 Antworten): " + JSON.stringify(row).slice(0, 80));
        continue;
      }
      const text = String(row[0]).trim();
      const answers = row.slice(1).map((x) => String(x).trim());
      if (!text || answers.some((x) => !x)) continue;
      if (want[text]) {
        console.log("[quiz] doppelte Frage übersprungen: " + text);
        continue;
      }
      want[text] = { cat: cat, answers: answers };
    }
  }

  let added = 0, changed = 0, off = 0, total = 0;
  app.runInTransaction((tx) => {
    const col = tx.findCollectionByNameOrId("quiz_questions");
    const have = list(tx.findRecordsByFilter("quiz_questions", "", "", 0, 0));
    for (const rec of have) {
      const text = rec.getString("text");
      const w = want[text];
      if (!w) {
        if (rec.getBool("active")) { rec.set("active", false); tx.save(rec); off++; }
        continue;
      }
      delete want[text];
      total++;
      if (!rec.getBool("active") || rec.getString("cat") !== w.cat || JSON.stringify(jget(rec, "answers", [])) !== JSON.stringify(w.answers)) {
        rec.set("active", true);
        rec.set("cat", w.cat);
        rec.set("answers", w.answers);
        tx.save(rec);
        changed++;
      }
    }
    for (const text in want) {
      const rec = new Record(col);
      rec.set("text", text);
      rec.set("cat", want[text].cat);
      rec.set("answers", want[text].answers);
      rec.set("active", true);
      tx.save(rec);
      added++;
      total++;
    }
  });
  console.log("[quiz] Fragenbibliothek: " + total + " Fragen aus " + files + " Dateien (neu " + added + ", geändert " + changed + ", abgeschaltet " + off + ")");
}

module.exports = { home, create, join, start, answer, advance, end, state, ranking, syncLibrary };
