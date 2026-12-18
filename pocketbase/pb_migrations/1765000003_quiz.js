/// <reference path="../pb_data/types.d.ts" />
// Tabellen für das Quiz.
//   quiz_questions  Fragenbibliothek (kommt aus pocketbase/import/quiz/*.json, siehe pb_hooks/quiz.pb.js)
//   quiz_rounds     ein Spiel: Quizabend reihum ("turns"), Schnellrunde ("live") oder allein ("solo")
//   quiz_players    Teilnehmer eines Spiels mit Punktestand. Bei "ein Handy reihum" sind das nur Namen ohne Konto.
//   quiz_answers    jede Antwort, auch "keine Antwort" bei Zeitablauf
// Schreiben geht nur über die Endpunkte /api/quiz/... (Hook). Fragen und Antworten sind von außen gar nicht lesbar,
// damit niemand die Lösung im Browser nachschlagen kann.
migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const loggedIn = "@request.auth.id != ''";

  const questions = new Collection({
    type: "base",
    name: "quiz_questions",
    fields: [
      { name: "cat", type: "text", required: true, max: 60 },
      { name: "text", type: "text", required: true, max: 400 },
      { name: "answers", type: "json", maxSize: 4000 }, // [richtig, falsch, falsch, falsch]
      { name: "info", type: "text", max: 1000 }, // "Gut zu wissen", darf fehlen
      { name: "active", type: "bool" },
    ],
    indexes: ["CREATE INDEX idx_quiz_questions_cat ON quiz_questions (cat)"],
  });
  app.save(questions);

  const rounds = new Collection({
    type: "base",
    name: "quiz_rounds",
    listRule: loggedIn,
    viewRule: loggedIn,
    fields: [
      { name: "mode", type: "select", values: ["turns", "live", "solo"], maxSelect: 1, required: true },
      { name: "shared", type: "bool" }, // Quizabend an einem Handy, das reihum geht
      { name: "host", type: "relation", collectionId: users.id, maxSelect: 1 },
      { name: "host_name", type: "text", max: 80 },
      { name: "cats", type: "json", maxSize: 4000 },
      { name: "rounds", type: "number", onlyInt: true }, // Quizabend: Zahl der Runden (je eine Kategorie)
      { name: "count", type: "number", onlyInt: true }, // Zahl der Fragen insgesamt
      { name: "secs", type: "number", onlyInt: true }, // Zeit je Frage, 0 = ohne Zeit
      { name: "state", type: "select", values: ["lobby", "ready", "question", "reveal", "done"], maxSelect: 1, required: true },
      { name: "idx", type: "number", onlyInt: true },
      { name: "turn", type: "json", maxSize: 2000 }, // Quizabend: wer ist dran, welche Runde, welche Kategorie
      { name: "q", type: "json", maxSize: 8000 }, // aktuelle Frage ohne Lösung, ab der Auflösung mit Lösung
      { name: "q_start", type: "number", onlyInt: true },
      { name: "q_ends", type: "number", onlyInt: true },
      { name: "reveal_at", type: "number", onlyInt: true },
      { name: "ts", type: "number", onlyInt: true },
      { name: "ended", type: "number", onlyInt: true },
      { name: "qids", type: "json", maxSize: 8000, hidden: true }, // Reihenfolge der Fragen
      { name: "plan", type: "json", maxSize: 20000, hidden: true }, // Quizabend: wer bekommt welche Frage
      { name: "sol", type: "number", onlyInt: true, hidden: true }, // richtige Antwort der aktuellen Frage
    ],
    indexes: ["CREATE INDEX idx_quiz_rounds_state ON quiz_rounds (state, ts)"],
  });
  app.save(rounds);

  const players = new Collection({
    type: "base",
    name: "quiz_players",
    listRule: loggedIn,
    viewRule: loggedIn,
    fields: [
      { name: "round", type: "relation", collectionId: rounds.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "seat", type: "number", onlyInt: true }, // Platz 0, 1, 2 ... in der Reihenfolge des Beitritts
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1 }, // leer bei Namen ohne Konto
      { name: "name", type: "text", max: 80 },
      { name: "score", type: "number", onlyInt: true }, // richtige Antworten
      { name: "asked", type: "number", onlyInt: true }, // gestellte Fragen
      { name: "ms", type: "number", onlyInt: true }, // Antwortzeit in Summe
      { name: "answered", type: "bool" }, // hat die aktuelle Frage beantwortet
      { name: "last", type: "number", onlyInt: true }, // Punkt aus der letzten Frage (0 oder 1)
      { name: "pick", type: "number", onlyInt: true }, // gewählte Antwort der letzten Frage, -1 = keine
      { name: "won", type: "bool" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_quiz_players_rs ON quiz_players (round, seat)"],
  });
  app.save(players);

  const answers = new Collection({
    type: "base",
    name: "quiz_answers",
    fields: [
      { name: "round", type: "relation", collectionId: rounds.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "seat", type: "number", onlyInt: true },
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1 },
      { name: "question", type: "relation", collectionId: questions.id, maxSelect: 1 },
      { name: "idx", type: "number", onlyInt: true },
      { name: "choice", type: "number", onlyInt: true }, // -1 = keine Antwort
      { name: "picked", type: "text", max: 400 }, // Text der gewählten Antwort, für die Auswertung
      { name: "ok", type: "bool" },
      { name: "ms", type: "number", onlyInt: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_quiz_answers_rsi ON quiz_answers (round, seat, idx)",
      "CREATE INDEX idx_quiz_answers_user ON quiz_answers (user)",
    ],
  });
  app.save(answers);
}, (app) => {
  for (const name of ["quiz_answers", "quiz_players", "quiz_rounds", "quiz_questions"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
