/// <reference path="../pb_data/types.d.ts" />
// Gemeinsamer Code für das Quiz. Wird von quiz.pb.js per require() geladen.
//
// Drei Spielarten:
//   turns  Quizabend: jede Runde eine Kategorie, reihum bekommt jeder eine eigene Frage.
//          Entweder an einem Handy (shared, Spieler sind nur Namen) oder jeder am eigenen Handy.
//          Ablauf: lobby -> ready (wer ist dran) -> question -> reveal -> ready -> ... -> done
//   live   Schnellrunde: alle bekommen gleichzeitig dieselbe Frage.
//          Ablauf: lobby -> question -> reveal -> question -> ... -> done
//   solo   allein, sonst wie live.
// Der Server wählt die Fragen, mischt die Antworten, misst die Zeit und zählt die Punkte (1 je richtige Antwort).
// Der Browser bekommt Lösung und Erklärung erst mit der Auflösung.

const STALE_MS = 24 * 3600e3; // unfertige Spiele werden nach einem Tag aufgeräumt
const OPEN_MS = 6 * 3600e3; // so lange erscheint ein offenes Spiel auf der Startseite
const REVEAL_WAIT_MS = 20e3; // danach darf jeder Mitspieler weiterschalten
const COUNTS = [5, 10, 15, 20]; // Fragen in Schnellrunde und Solo
const ROUNDS = [3, 5, 8, 13]; // Runden beim Quizabend
const SECS = [0, 10, 15, 20, 30]; // 0 = ohne Zeit (nicht in der Schnellrunde)
const MAX_SEATS = 6;
const LEVELS = [1, 2, 3, 4, 5]; // 1 Leicht, 2 Mittel, 3 Schwer, 4 Sehr schwer, 5 Experte
const DEFAULT_LEVEL = 2; // für Fragen ohne Angabe in der Datei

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

// gewählte Stufen aus einer Anfrage: sortiert, ohne Doppelte; leer = alle
function cleanLevels(v) {
  const out = [];
  for (const x of Array.isArray(v) ? v : []) {
    const n = Number(x);
    if (LEVELS.indexOf(n) >= 0 && out.indexOf(n) < 0) out.push(n);
  }
  return out.length === LEVELS.length ? [] : out.sort();
}

function cleanName(s) {
  return String(s || "").replace(/\s+/g, " ").trim().slice(0, 24);
}

function userName(auth) {
  return cleanName(auth.getString("name")) || cleanName(String(auth.getString("email") || "Gast").split("@")[0]);
}

function findRound(app, id) {
  try {
    return app.findRecordById("quiz_rounds", id);
  } catch (_) {
    return null;
  }
}

function playersOf(app, roundId) {
  return list(app.findRecordsByFilter("quiz_players", "round = {:r}", "seat", 0, 0, { r: roundId }));
}

function addPlayer(app, round, seat, name, userId) {
  const p = new Record(app.findCollectionByNameOrId("quiz_players"));
  p.set("round", round.id);
  p.set("seat", seat);
  p.set("name", name);
  if (userId) p.set("user", userId);
  p.set("pick", -1);
  app.save(p);
  return p;
}

// Für welchen Platz handelt der angemeldete Nutzer gerade? -1 = Zuschauer.
// An einem gemeinsamen Handy handelt der Gastgeber für den, der dran ist.
function actingSeat(round, players, userId) {
  if (round.getString("mode") === "turns" && round.getBool("shared")) {
    if (round.getString("host") !== userId) return -1;
    const t = jget(round, "turn", null);
    return t ? t.seat : 0;
  }
  for (const p of players) if (p.getString("user") === userId) return p.getInt("seat");
  return -1;
}

function publicRound(r) {
  return {
    id: r.id,
    mode: r.getString("mode"),
    shared: r.getBool("shared"),
    host: r.getString("host"),
    host_name: r.getString("host_name"),
    cats: jget(r, "cats", []),
    levels: jget(r, "levels", []),
    rounds: r.getInt("rounds"),
    count: r.getInt("count"),
    secs: r.getInt("secs"),
    state: r.getString("state"),
    idx: r.getInt("idx"),
    turn: jget(r, "turn", null),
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
    seat: p.getInt("seat"),
    user: p.getString("user"),
    name: p.getString("name"),
    score: p.getInt("score"),
    asked: p.getInt("asked"),
    ms: p.getInt("ms"),
    answered: p.getBool("answered"),
    last: p.getInt("last"),
    pick: p.getInt("pick"),
    won: p.getBool("won"),
  };
}

// Alle aktiven Fragen der gewählten Kategorien und Stufen, je Kategorie gemischt.
// Fragen, die einer der Spieler schon hatte, stehen hinten. levelOf sagt zu jeder Frage die Stufe.
function questionPool(app, cats, userIds, levels) {
  const rows = arrayOf(new DynamicModel({ id: "", cat: "", level: 0 }));
  app.db().newQuery("SELECT id, cat, level FROM quiz_questions WHERE active = 1").all(rows);
  const want = {};
  for (const c of cats) want[c] = true;
  levels = levels || [];
  const levelOf = {};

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

  const byCat = {};
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i].cat;
    const lv = rows[i].level || DEFAULT_LEVEL;
    if (cats.length && !want[c]) continue;
    if (levels.length && levels.indexOf(lv) < 0) continue;
    levelOf[rows[i].id] = lv;
    (byCat[c] = byCat[c] || []).push(rows[i].id);
  }
  for (const c in byCat) {
    const ids = shuffle(byCat[c]);
    byCat[c] = ids.filter((id) => !seen[id]).concat(ids.filter((id) => seen[id]));
    byCat[c].fresh = ids.filter((id) => !seen[id]).length;
  }
  return { byCat: byCat, levelOf: levelOf };
}

// Schnellrunde und Solo: n Fragen quer durch die Kategorien, neue zuerst.
function pickQuestions(app, cats, n, userIds, levels) {
  const byCat = questionPool(app, cats, userIds, levels).byCat;
  const fresh = [], old = [];
  for (const c in byCat) {
    byCat[c].forEach((id, i) => (i < byCat[c].fresh ? fresh : old).push(id));
  }
  return shuffle(fresh).concat(shuffle(old)).slice(0, n);
}

// Quizabend: je Runde eine Kategorie, darin für jeden Platz eine eigene Frage. Wer anfängt, wechselt von Runde zu Runde.
// Damit es gerecht bleibt, haben die Fragen einer Runde möglichst alle dieselbe Stufe (je Runde zufällig gewählt).
function planTurns(app, round, players) {
  const n = players.length;
  const users = players.map((p) => p.getString("user")).filter((u) => u);
  const pool = questionPool(app, jget(round, "cats", []), users, jget(round, "levels", []));
  const byCat = pool.byCat;
  const cats = shuffle(Object.keys(byCat).filter((c) => byCat[c].length >= n)).slice(0, round.getInt("rounds"));
  const qids = [], plan = [];
  cats.forEach((cat, r) => {
    const ids = byCat[cat];
    const isFresh = {};
    ids.forEach((id, i) => { isFresh[id] = i < ids.fresh; });
    const groups = {};
    ids.forEach((id) => { (groups[pool.levelOf[id]] = groups[pool.levelOf[id]] || []).push(id); });
    let options = Object.keys(groups).filter((lv) => groups[lv].length >= n);
    const unseen = options.filter((lv) => groups[lv].slice(0, n).every((id) => isFresh[id]));
    if (unseen.length) options = unseen;
    const lv = options.length ? options[Math.floor(Math.random() * options.length)] : null;
    const pick = lv ? groups[lv].slice(0, n) : ids.slice(0, n);
    for (let k = 0; k < n; k++) {
      qids.push(pick[k]);
      plan.push({ seat: players[(r + k) % n].getInt("seat"), r: r, k: k, cat: cat, lv: pool.levelOf[pick[k]] });
    }
  });
  round.set("qids", qids);
  round.set("plan", plan);
  round.set("rounds", cats.length);
  round.set("count", qids.length);
  return qids.length;
}

// Spiel beginnt: Fragen festlegen und erste Frage bzw. ersten Zug anzeigen.
function begin(app, round) {
  const players = playersOf(app, round.id);
  if (round.getString("mode") === "turns") {
    if (!planTurns(app, round, players)) return "In den gewählten Kategorien und Stufen gibt es nicht genug Fragen.";
    setReady(app, round, 0);
    return null;
  }
  const users = players.map((p) => p.getString("user")).filter((u) => u);
  const qids = pickQuestions(app, jget(round, "cats", []), round.getInt("count"), users, jget(round, "levels", []));
  if (!qids.length) return "In den gewählten Kategorien und Stufen gibt es keine Fragen.";
  round.set("qids", qids);
  round.set("count", qids.length);
  startQuestion(app, round, 0);
  return null;
}

function resetAnswered(app, roundId) {
  for (const p of playersOf(app, roundId)) {
    if (p.getBool("answered")) {
      p.set("answered", false);
      app.save(p);
    }
  }
}

// Quizabend: nächster Zug. Zeigt, wer dran ist, die Frage kommt erst auf Knopfdruck.
function setReady(app, round, idx) {
  const plan = jget(round, "plan", []);
  if (idx >= plan.length) return finish(app, round);
  const t = plan[idx];
  const players = playersOf(app, round.id);
  let name = "";
  for (const p of players) if (p.getInt("seat") === t.seat) name = p.getString("name");
  resetAnswered(app, round.id);
  round.set("idx", idx);
  round.set("state", "ready");
  round.set("turn", { seat: t.seat, name: name, r: t.r, k: t.k, n: players.length, rounds: round.getInt("rounds"), cat: t.cat, level: t.lv || 0 });
  round.set("q", null);
  app.save(round);
}

function startQuestion(app, round, idx) {
  const qids = jget(round, "qids", []);
  let q = null;
  if (idx < qids.length) {
    try {
      q = app.findRecordById("quiz_questions", qids[idx]);
    } catch (_) {}
  }
  if (!q) return finish(app, round);

  resetAnswered(app, round.id);
  const ans = jget(q, "answers", []);
  const order = shuffle([0, 1, 2, 3]);
  const now = Date.now();
  const secs = round.getInt("secs");
  round.set("idx", idx);
  round.set("state", "question");
  round.set("q", { cat: q.getString("cat"), level: q.getInt("level") || DEFAULT_LEVEL, text: q.getString("text"), answers: order.map((i) => String(ans[i])) });
  round.set("sol", order.indexOf(0));
  round.set("q_start", now);
  round.set("q_ends", secs > 0 ? now + secs * 1000 : 0);
  app.save(round);
}

// Auflösung: Punkte gutschreiben, fehlende Antworten als "keine Antwort" festhalten, Lösung und Erklärung freigeben.
function reveal(app, round) {
  const idx = round.getInt("idx");
  const turns = round.getString("mode") === "turns";
  const turn = jget(round, "turn", null);
  const qids = jget(round, "qids", []);
  const now = Date.now();
  const answers = list(app.findRecordsByFilter("quiz_answers", "round = {:r} && idx = {:i}", "", 0, 0, { r: round.id, i: idx }));
  const by = {};
  const dist = [0, 0, 0, 0];
  for (const a of answers) {
    by[a.getInt("seat")] = a;
    const c = a.getInt("choice");
    if (c >= 0 && c < 4) dist[c]++;
  }
  for (const p of playersOf(app, round.id)) {
    const seat = p.getInt("seat");
    if (turns && (!turn || turn.seat !== seat)) continue; // beim Quizabend zählt nur, wer dran war
    let a = by[seat];
    if (!a) {
      a = new Record(app.findCollectionByNameOrId("quiz_answers"));
      a.set("round", round.id);
      a.set("seat", seat);
      if (p.getString("user")) a.set("user", p.getString("user"));
      a.set("question", qids[idx] || "");
      a.set("idx", idx);
      a.set("choice", -1);
      a.set("ok", false);
      a.set("ms", Math.max(0, now - round.getInt("q_start")));
      app.save(a);
    }
    const ok = a.getBool("ok");
    p.set("last", ok ? 1 : 0);
    p.set("pick", a.getInt("choice"));
    p.set("score", p.getInt("score") + (ok ? 1 : 0));
    p.set("asked", p.getInt("asked") + 1);
    p.set("ms", p.getInt("ms") + a.getInt("ms"));
    app.save(p);
  }
  const q = jget(round, "q", {});
  q.correct = round.getInt("sol");
  q.dist = dist;
  try {
    q.ex = app.findRecordById("quiz_questions", qids[idx]).getString("info");
  } catch (_) {}
  round.set("q", q);
  round.set("state", "reveal");
  round.set("reveal_at", now);
  app.save(round);
}

function finish(app, round) {
  const players = playersOf(app, round.id);
  let best = 0;
  for (const p of players) best = Math.max(best, p.getInt("score"));
  const contest = round.getString("mode") !== "solo" && players.length > 1;
  for (const p of players) {
    p.set("answered", false);
    p.set("won", contest && best > 0 && p.getInt("score") === best);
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
  const players = playersOf(app, round.id);
  const seat = actingSeat(round, players, userId);
  let choice = null;
  const st = round.getString("state");
  if (seat >= 0 && (st === "question" || st === "reveal")) {
    const a = app.findRecordsByFilter("quiz_answers", "round = {:r} && seat = {:s} && idx = {:i}", "", 1, 0, {
      r: round.id, s: seat, i: round.getInt("idx"),
    });
    if (a.length && a[0].getInt("choice") >= 0) choice = a[0].getInt("choice");
  }
  return { now: Date.now(), round: publicRound(round), players: players.map(publicPlayer), me: { id: userId, seat: seat, choice: choice } };
}

// ---------- Endpunkte ----------

function home(e) {
  const app = e.app;
  const sql = "SELECT cat, count(*) AS n FROM quiz_questions WHERE active = 1 GROUP BY cat ORDER BY cat";
  const cats = arrayOf(new DynamicModel({ cat: "", n: 0 }));
  app.db().newQuery(sql).all(cats);
  if (!cats.length) {
    // Beim allerersten Start läuft der Abgleich, bevor die Tabellen angelegt sind. Dann hier nachholen.
    try {
      syncLibrary(app);
      app.db().newQuery(sql).all(cats);
    } catch (err) {
      console.log("[quiz] Fragenbibliothek konnte nicht geladen werden: " + err);
    }
  }
  // Stufen mit Anzahl. Steht bei Fragen noch keine Stufe (gleich nach einem Update), den Abgleich einmal nachholen.
  const lsql = "SELECT level, count(*) AS n FROM quiz_questions WHERE active = 1 GROUP BY level";
  let lrows = arrayOf(new DynamicModel({ level: 0, n: 0 }));
  app.db().newQuery(lsql).all(lrows);
  for (let i = 0; i < lrows.length; i++) {
    if (lrows[i].level) continue;
    try {
      syncLibrary(app);
      lrows = arrayOf(new DynamicModel({ level: 0, n: 0 }));
      app.db().newQuery(lsql).all(lrows);
    } catch (err) {
      console.log("[quiz] Fragenbibliothek konnte nicht geladen werden: " + err);
    }
    break;
  }
  const perLevel = {};
  for (let i = 0; i < lrows.length; i++) perLevel[lrows[i].level || DEFAULT_LEVEL] = (perLevel[lrows[i].level || DEFAULT_LEVEL] || 0) + lrows[i].n;
  const outCats = [];
  for (let i = 0; i < cats.length; i++) outCats.push({ name: cats[i].cat, n: cats[i].n });

  const since = Date.now() - OPEN_MS;
  const open = list(app.findRecordsByFilter("quiz_rounds", "mode != 'solo' && shared = false && state != 'done' && ts > {:t}", "-ts", 20, 0, { t: since }));
  const outOpen = open.map((r) => {
    const ps = playersOf(app, r.id);
    return {
      id: r.id, mode: r.getString("mode"), host_name: r.getString("host_name"), state: r.getString("state"),
      idx: r.getInt("idx"), count: r.getInt("count"), players: ps.map((p) => p.getString("name")),
      joined: ps.some((p) => p.getString("user") === e.auth.id),
    };
  });

  // eigenes Spiel, das noch läuft (Solo oder Quizabend an einem Handy)
  const mine = app.findRecordsByFilter("quiz_rounds", "(mode = 'solo' || shared = true) && state != 'done' && host = {:u} && ts > {:t}", "-ts", 1, 0, { u: e.auth.id, t: since });
  const resume = mine.length ? { id: mine[0].id, mode: mine[0].getString("mode"), idx: mine[0].getInt("idx"), count: mine[0].getInt("count") } : null;

  // bekannte Namen als Vorschläge für "ein Handy reihum"
  const names = arrayOf(new DynamicModel({ name: "" }));
  app.db().newQuery("SELECT name FROM users WHERE name != '' UNION SELECT name FROM quiz_players WHERE name != '' LIMIT 40").all(names);
  const outNames = [];
  for (let i = 0; i < names.length; i++) outNames.push(names[i].name);

  return e.json(200, {
    cats: outCats, open: outOpen, resume: resume, names: outNames, me: userName(e.auth),
    counts: COUNTS, rounds: ROUNDS, secs: SECS, maxSeats: MAX_SEATS, canInvite: isOwner(app, e.auth),
    levels: LEVELS.map((lv) => ({ level: lv, n: perLevel[lv] || 0 })),
  });
}

function create(e) {
  const app = e.app;
  const body = e.requestInfo().body || {};
  const mode = ["turns", "live", "solo"].indexOf(body.mode) >= 0 ? body.mode : "turns";
  const shared = mode === "turns" && body.shared === true;
  const count = COUNTS.indexOf(Number(body.count)) >= 0 ? Number(body.count) : 10;
  const rounds = ROUNDS.indexOf(Number(body.rounds)) >= 0 ? Number(body.rounds) : 13;
  let secs = SECS.indexOf(Number(body.secs)) >= 0 ? Number(body.secs) : 20;
  if (mode === "live" && secs === 0) secs = 20;
  const cats = Array.isArray(body.cats) ? body.cats.slice(0, 60).map((c) => String(c).slice(0, 60)) : [];
  const levels = cleanLevels(body.levels);

  const names = [];
  if (shared) {
    for (const raw of Array.isArray(body.names) ? body.names : []) {
      const n = cleanName(raw);
      if (n) names.push(n);
    }
    if (names.length < 2) throw new BadRequestError("Bitte mindestens zwei Namen eintragen.");
    if (names.length > MAX_SEATS) throw new BadRequestError("Höchstens " + MAX_SEATS + " Personen an einem Handy.");
    const lower = names.map((n) => n.toLowerCase());
    if (lower.some((n, i) => lower.indexOf(n) !== i)) throw new BadRequestError("Jeder Name darf nur einmal vorkommen.");
  }

  let id = null;
  let fail = null;
  app.runInTransaction((tx) => {
    cleanup(tx);
    const round = new Record(tx.findCollectionByNameOrId("quiz_rounds"));
    round.set("mode", mode);
    round.set("shared", shared);
    round.set("host", e.auth.id);
    round.set("host_name", userName(e.auth));
    round.set("cats", cats);
    round.set("levels", levels);
    round.set("rounds", mode === "turns" ? rounds : 0);
    round.set("count", mode === "turns" ? 0 : count);
    round.set("secs", secs);
    round.set("state", "lobby");
    round.set("ts", Date.now());
    tx.save(round);
    id = round.id;

    if (shared) {
      // Trägt jemand den Namen des angemeldeten Kontos, zählen seine Fragen als "schon gesehen"
      const mine = userName(e.auth).toLowerCase();
      names.forEach((n, i) => addPlayer(tx, round, i, n, n.toLowerCase() === mine ? e.auth.id : ""));
    } else {
      addPlayer(tx, round, 0, userName(e.auth), e.auth.id);
    }
    if (shared || mode === "solo") fail = begin(tx, round);
    else if (!Object.keys(questionPool(tx, cats, [], levels).byCat).length) fail = "In den gewählten Kategorien und Stufen gibt es keine Fragen.";
    if (fail) tx.delete(round);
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
    if (!round) { fail = "Dieses Spiel gibt es nicht mehr."; return; }
    const mode = round.getString("mode");
    const players = playersOf(tx, id);
    if (players.some((p) => p.getString("user") === e.auth.id)) return;
    if (mode === "solo" || round.getBool("shared")) { fail = "Bei diesem Spiel kann man nicht einsteigen."; return; }
    if (round.getString("state") === "done") { fail = "Das Spiel ist schon vorbei."; return; }
    if (mode === "turns" && round.getString("state") !== "lobby") { fail = "Der Quizabend läuft schon. Einsteigen geht nur vor dem Start."; return; }
    if (mode === "turns" && players.length >= MAX_SEATS) { fail = "Der Quizabend ist voll (höchstens " + MAX_SEATS + ")."; return; }
    let seat = 0;
    for (const p of players) seat = Math.max(seat, p.getInt("seat") + 1);
    addPlayer(tx, round, seat, userName(e.auth), e.auth.id);
    tx.save(round); // Anstoß für alle, die das Spiel offen haben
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
    if (!round) { fail = "Dieses Spiel gibt es nicht mehr."; return; }
    if (round.getString("host") !== e.auth.id) { fail = "Nur der Gastgeber kann starten."; return; }
    if (round.getString("state") !== "lobby") return;
    if (round.getString("mode") === "turns" && playersOf(tx, id).length < 2) { fail = "Für den Quizabend braucht es mindestens zwei Personen."; return; }
    fail = begin(tx, round);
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
    if (!round) { fail = "Dieses Spiel gibt es nicht mehr."; return; }
    const now = Date.now();
    const ends = round.getInt("q_ends");
    if (round.getString("state") !== "question" || round.getInt("idx") !== idx || (ends > 0 && now > ends + 1500)) {
      fail = "Die Zeit für diese Frage ist vorbei.";
      return;
    }
    const turns = round.getString("mode") === "turns";
    const players = playersOf(tx, id);
    const seat = actingSeat(round, players, e.auth.id);
    if (seat < 0) { fail = "Du spielst hier nicht mit."; return; }
    if (turns && seat !== (jget(round, "turn", {}).seat)) { fail = "Du bist gerade nicht dran."; return; }
    let p = null;
    for (const x of players) if (x.getInt("seat") === seat) p = x;
    if (!p) { fail = "Du spielst hier nicht mit."; return; }
    if (p.getBool("answered")) { fail = "Du hast schon geantwortet."; return; }

    const q = jget(round, "q", {});
    const qids = jget(round, "qids", []);
    const a = new Record(tx.findCollectionByNameOrId("quiz_answers"));
    a.set("round", id);
    a.set("seat", seat);
    if (p.getString("user")) a.set("user", p.getString("user"));
    a.set("question", qids[idx] || "");
    a.set("idx", idx);
    a.set("choice", choice);
    a.set("picked", String((q.answers || [])[choice] || ""));
    a.set("ok", choice === round.getInt("sol"));
    a.set("ms", Math.max(0, now - round.getInt("q_start")));
    tx.save(a);

    p.set("answered", true);
    tx.save(p);

    // Quizabend: sofort auflösen. Sonst erst, wenn alle geantwortet haben.
    if (turns || playersOf(tx, id).every((x) => x.getBool("answered"))) reveal(tx, round);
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
    if (!round) { fail = "Dieses Spiel gibt es nicht mehr."; return; }
    const state = round.getString("state");
    const idx = round.getInt("idx");
    if (state !== body.state || idx !== Number(body.idx)) return;
    const host = round.getString("host") === e.auth.id;
    const turns = round.getString("mode") === "turns";
    const seat = actingSeat(round, playersOf(tx, id), e.auth.id);
    if (seat < 0 && !host) { fail = "Du spielst hier nicht mit."; return; }
    const myTurn = turns && seat === (jget(round, "turn", {}).seat);
    const now = Date.now();
    if (state === "ready") {
      // Frage zeigen: wer dran ist, oder der Gastgeber
      if (myTurn || host) startQuestion(tx, round, idx);
    } else if (state === "question") {
      const ends = round.getInt("q_ends");
      // Zeit abgelaufen. Beim Quizabend darf der Gastgeber auch so auflösen (falls jemand weg ist).
      if ((ends > 0 && now >= ends - 300) || (turns && host && body.force === true)) reveal(tx, round);
    } else if (state === "reveal") {
      if (host || myTurn || now > round.getInt("reveal_at") + REVEAL_WAIT_MS) {
        if (turns) setReady(tx, round, idx + 1);
        else startQuestion(tx, round, idx + 1);
      }
    }
  });
  if (fail) throw new BadRequestError(fail);
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

// Gastgeber beendet das Spiel vorzeitig. Wurde noch keine Frage aufgelöst, wird es gelöscht.
function end(e) {
  const app = e.app;
  const id = e.request.pathValue("id");
  let fail = null;
  let gone = false;
  app.runInTransaction((tx) => {
    const round = findRound(tx, id);
    if (!round) { gone = true; return; }
    if (round.getString("host") !== e.auth.id) { fail = "Nur der Gastgeber kann das Spiel beenden."; return; }
    if (round.getString("state") === "done") return;
    if (!playersOf(tx, id).some((p) => p.getInt("asked") > 0)) {
      tx.delete(round);
      gone = true;
      return;
    }
    finish(tx, round);
  });
  if (fail) throw new BadRequestError(fail);
  if (gone) return e.json(200, { gone: true });
  return e.json(200, stateOf(app, findRound(app, id), e.auth.id));
}

function state(e) {
  const round = findRound(e.app, e.request.pathValue("id"));
  if (!round) throw new NotFoundError("Dieses Spiel gibt es nicht mehr.");
  return e.json(200, stateOf(e.app, round, e.auth.id));
}

// Alle Fragen eines beendeten Spiels mit Antworten und Erklärung, für die Auswertung.
function log(e) {
  const app = e.app;
  const round = findRound(app, e.request.pathValue("id"));
  if (!round) throw new NotFoundError("Dieses Spiel gibt es nicht mehr.");
  if (round.getString("state") !== "done") throw new BadRequestError("Die Auswertung gibt es erst nach dem Spiel.");
  const cache = {};
  const out = list(app.findRecordsByFilter("quiz_answers", "round = {:r}", "idx,seat", 0, 0, { r: round.id })).map((a) => {
    const qid = a.getString("question");
    if (!(qid in cache)) {
      try {
        const q = app.findRecordById("quiz_questions", qid);
        cache[qid] = { cat: q.getString("cat"), level: q.getInt("level") || DEFAULT_LEVEL, q: q.getString("text"), correct: String(jget(q, "answers", [""])[0]), ex: q.getString("info") };
      } catch (_) {
        cache[qid] = { cat: "", level: 0, q: "(Frage nicht mehr vorhanden)", correct: "", ex: "" };
      }
    }
    const q = cache[qid];
    return {
      idx: a.getInt("idx"), seat: a.getInt("seat"), cat: q.cat, level: q.level, q: q.q, correct: q.correct, ex: q.ex,
      picked: a.getInt("choice") < 0 ? null : a.getString("picked"), ok: a.getBool("ok"), ms: a.getInt("ms"),
    };
  });
  return e.json(200, { entries: out });
}

// Gesamtrangliste über alle beendeten Spiele und die letzten Spiele.
// Gezählt wird nach Namen, damit auch Mitspieler ohne Konto (ein Handy reihum) in der Liste stehen.
function ranking(e) {
  const app = e.app;
  const mode = e.request.url.query().get("mode");
  const filtered = ["turns", "live", "solo"].indexOf(mode) >= 0;
  const rows = arrayOf(new DynamicModel({ name: "", score: 0, asked: 0, ms: 0, rounds: 0, wins: 0 }));
  app.db().newQuery(
    "SELECT max(p.name) AS name, sum(p.score) AS score, sum(p.asked) AS asked, sum(p.ms) AS ms, count(*) AS rounds, sum(p.won) AS wins " +
    "FROM quiz_players p JOIN quiz_rounds r ON r.id = p.round " +
    "WHERE r.state = 'done' AND p.asked > 0" + (filtered ? " AND r.mode = {:m}" : "") +
    " GROUP BY lower(trim(p.name)) ORDER BY score DESC, asked ASC, ms ASC"
  ).bind({ m: mode || "" }).all(rows);
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    out.push({ name: r.name, score: r.score, asked: r.asked, ms: r.ms, rounds: r.rounds, wins: r.wins });
  }

  const filter = "state = 'done'" + (filtered ? " && mode = {:m}" : "");
  const recent = list(app.findRecordsByFilter("quiz_rounds", filter, "-ended", 12, 0, { m: mode || "" })).map((r) => ({
    id: r.id, mode: r.getString("mode"), ended: r.getInt("ended"), host_name: r.getString("host_name"),
    players: playersOf(app, r.id).map((p) => ({ name: p.getString("name"), score: p.getInt("score"), asked: p.getInt("asked"), won: p.getBool("won") }))
      .sort((a, b) => b.score - a.score),
  }));
  return e.json(200, { rows: out, recent: recent, me: userName(e.auth) });
}

// ---------- Fragenbibliothek ----------
// Gleicht die Tabelle quiz_questions mit den Dateien in pocketbase/import/quiz/*.json ab.
// Format je Datei: { "cat": "Geografie", "q": [["Frage", "richtig", "falsch", "falsch", "falsch", "Gut zu wissen (darf fehlen)"], ...] }
// Neue Fragen kommen dazu, geänderte werden angepasst, entfernte werden abgeschaltet (nie gelöscht).
// ---------- Einladung ----------
// Der Besitzer lädt einen Mitspieler mit Name und E-Mail ein und bekommt einen Link zum Weitergeben.
// Über den Link wählt der Mitspieler sein Passwort selbst. Der Link ist ein Passwort-Token von PocketBase:
// er gilt so lange, wie in der Tabelle "users" eingestellt (Standard 30 Minuten), und nur, bis ein Passwort gesetzt ist.

// Besitzer ist, wessen E-Mail in QUIZ_OWNER_EMAIL bzw. PC_OWNER_EMAIL steht oder zu einem Admin-Konto von PocketBase gehört.
function isOwner(app, auth) {
  const mail = String(auth.getString("email") || "").trim().toLowerCase();
  if (!mail) return false;
  const env = String($os.getenv("QUIZ_OWNER_EMAIL") || $os.getenv("PC_OWNER_EMAIL") || "").trim().toLowerCase();
  if (env && env === mail) return true;
  try {
    app.findAuthRecordByEmail("_superusers", mail);
    return true;
  } catch (_) {
    return false;
  }
}

function invite(e) {
  const app = e.app;
  if (!isOwner(app, e.auth)) throw new ForbiddenError("Einladen kann nur der Besitzer der Seite.");
  const body = e.requestInfo().body || {};
  const name = cleanName(body.name);
  const email = String(body.email || "").trim().toLowerCase();
  if (!name) throw new BadRequestError("Bitte einen Namen eintragen.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) throw new BadRequestError("Bitte eine gültige E-Mail-Adresse eintragen.");

  let rec = null;
  let existed = false;
  try {
    rec = app.findAuthRecordByEmail("users", email);
    existed = true;
  } catch (_) {
    rec = new Record(app.findCollectionByNameOrId("users"));
    rec.setEmail(email);
    rec.set("name", name);
    rec.setVerified(true);
    rec.setPassword($security.randomString(40)); // Platzhalter, den niemand kennt; das echte Passwort wählt der Mitspieler
    try {
      app.save(rec);
    } catch (err) {
      console.log("[quiz] Einladung fehlgeschlagen: " + err);
      throw new BadRequestError("Das Konto konnte nicht angelegt werden.");
    }
  }
  return e.json(200, {
    token: rec.newPasswordResetToken(),
    name: cleanName(rec.getString("name")) || name,
    existed: existed,
    minutes: Math.round(rec.collection().passwordResetToken.duration / 60),
  });
}

function invitedRecord(app, token) {
  let rec = null;
  try {
    rec = app.findAuthRecordByToken(String(token || ""), "passwordReset");
  } catch (_) {}
  if (!rec || rec.collection().name !== "users") throw new BadRequestError("Dieser Link ist abgelaufen oder wurde schon benutzt. Bitte um einen neuen.");
  return rec;
}

// ohne Anmeldung: zeigt nur, für wen der Link gilt
function inviteCheck(e) {
  const rec = invitedRecord(e.app, (e.requestInfo().body || {}).token);
  return e.json(200, { name: userName(rec) });
}

// ohne Anmeldung: Passwort setzen und gleich anmelden
function inviteAccept(e) {
  const body = e.requestInfo().body || {};
  const rec = invitedRecord(e.app, body.token);
  const pw = String(body.password || "");
  if (pw.length < 8) throw new BadRequestError("Das Passwort braucht mindestens 8 Zeichen.");
  if (pw.length > 71) throw new BadRequestError("Das Passwort ist zu lang (höchstens 71 Zeichen).");
  rec.setPassword(pw);
  try {
    e.app.save(rec);
  } catch (err) {
    throw new BadRequestError("Dieses Passwort wurde nicht angenommen. Bitte ein anderes wählen.");
  }
  return $apis.recordAuthResponse(e, rec, "password");
}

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
    for (const raw of data.q || []) {
      // Die Stufe (1 bis 5) steht als Zahl vorn. Fehlt sie, gilt die Frage als "Mittel".
      let row = raw;
      let level = DEFAULT_LEVEL;
      if (Array.isArray(raw) && typeof raw[0] === "number") {
        if (LEVELS.indexOf(raw[0]) >= 0) level = raw[0];
        else console.log("[quiz] " + name + ": unbekannte Stufe " + raw[0] + ", nehme " + DEFAULT_LEVEL + ": " + JSON.stringify(raw).slice(0, 80));
        row = raw.slice(1);
      }
      if (!Array.isArray(row) || row.length < 5 || row.length > 6) {
        console.log("[quiz] " + name + ": Frage braucht 5 oder 6 Einträge (Frage, 4 Antworten, Erklärung), davor wahlweise die Stufe: " + JSON.stringify(raw).slice(0, 80));
        continue;
      }
      const text = String(row[0]).trim();
      const answers = row.slice(1, 5).map((x) => String(x).trim());
      if (!text || answers.some((x) => !x)) continue;
      if (want[text]) {
        console.log("[quiz] doppelte Frage übersprungen: " + text);
        continue;
      }
      want[text] = { cat: cat, level: level, answers: answers, info: String(row[5] || "").trim() };
    }
  }

  let added = 0, changed = 0, off = 0, total = 0;
  app.runInTransaction((tx) => {
    const col = tx.findCollectionByNameOrId("quiz_questions");
    // Gleich nach einem Update läuft dieser Abgleich einmal, bevor die Spalte "level" angelegt ist. Dann ohne Stufen.
    const withLevel = !!col.fields.getByName("level");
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
      if (!rec.getBool("active") || rec.getString("cat") !== w.cat || rec.getString("info") !== w.info ||
          (withLevel && rec.getInt("level") !== w.level) ||
          JSON.stringify(jget(rec, "answers", [])) !== JSON.stringify(w.answers)) {
        rec.set("active", true);
        rec.set("cat", w.cat);
        rec.set("answers", w.answers);
        rec.set("info", w.info);
        if (withLevel) rec.set("level", w.level);
        tx.save(rec);
        changed++;
      }
    }
    for (const text in want) {
      const rec = new Record(col);
      rec.set("text", text);
      rec.set("cat", want[text].cat);
      rec.set("answers", want[text].answers);
      rec.set("info", want[text].info);
      if (withLevel) rec.set("level", want[text].level);
      rec.set("active", true);
      tx.save(rec);
      added++;
      total++;
    }
  });
  console.log("[quiz] Fragenbibliothek: " + total + " Fragen aus " + files + " Dateien (neu " + added + ", geändert " + changed + ", abgeschaltet " + off + ")");
}

module.exports = { home, create, join, start, answer, advance, end, state, log, ranking, syncLibrary, invite, inviteCheck, inviteAccept };
