/// <reference path="../pb_data/types.d.ts" />
// Tabellen für das Quiz.
//   quiz_questions  Fragenbibliothek (kommt aus pocketbase/import/quiz/*.json, siehe pb_hooks/quiz.pb.js)
//   quiz_rounds     eine Runde (live mit mehreren oder solo)
//   quiz_players    Teilnehmer einer Runde mit Punktestand
//   quiz_answers    jede abgegebene Antwort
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
      { name: "mode", type: "select", values: ["live", "solo"], maxSelect: 1, required: true },
      { name: "host", type: "relation", collectionId: users.id, maxSelect: 1 },
      { name: "host_name", type: "text", max: 80 },
      { name: "cats", type: "json", maxSize: 4000 },
      { name: "count", type: "number", onlyInt: true },
      { name: "secs", type: "number", onlyInt: true },
      { name: "state", type: "select", values: ["lobby", "question", "reveal", "done"], maxSelect: 1, required: true },
      { name: "idx", type: "number", onlyInt: true },
      { name: "q", type: "json", maxSize: 8000 }, // aktuelle Frage ohne Lösung, ab der Auflösung mit Lösung
      { name: "q_start", type: "number", onlyInt: true },
      { name: "q_ends", type: "number", onlyInt: true },
      { name: "reveal_at", type: "number", onlyInt: true },
      { name: "ts", type: "number", onlyInt: true },
      { name: "ended", type: "number", onlyInt: true },
      { name: "qids", type: "json", maxSize: 4000, hidden: true }, // Reihenfolge der Fragen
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
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, required: true },
      { name: "name", type: "text", max: 80 },
      { name: "score", type: "number", onlyInt: true },
      { name: "hits", type: "number", onlyInt: true }, // richtige Antworten
      { name: "asked", type: "number", onlyInt: true }, // gespielte Fragen (wird am Ende gesetzt)
      { name: "answered", type: "bool" }, // hat die aktuelle Frage beantwortet
      { name: "last", type: "number", onlyInt: true }, // Punkte aus der letzten Frage
      { name: "pick", type: "number", onlyInt: true }, // gewählte Antwort der letzten Frage, -1 = keine
      { name: "won", type: "bool" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_quiz_players_ru ON quiz_players (round, user)"],
  });
  app.save(players);

  const answers = new Collection({
    type: "base",
    name: "quiz_answers",
    fields: [
      { name: "round", type: "relation", collectionId: rounds.id, maxSelect: 1, required: true, cascadeDelete: true },
      { name: "user", type: "relation", collectionId: users.id, maxSelect: 1, required: true },
      { name: "question", type: "relation", collectionId: questions.id, maxSelect: 1 },
      { name: "idx", type: "number", onlyInt: true },
      { name: "choice", type: "number", onlyInt: true },
      { name: "ok", type: "bool" },
      { name: "points", type: "number", onlyInt: true },
      { name: "ms", type: "number", onlyInt: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_quiz_answers_rui ON quiz_answers (round, user, idx)",
      "CREATE INDEX idx_quiz_answers_user ON quiz_answers (user)",
    ],
  });
  app.save(answers);
}, (app) => {
  for (const name of ["quiz_answers", "quiz_players", "quiz_rounds", "quiz_questions"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
});
