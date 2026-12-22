// PC-Verwaltung: prüft den Besitzer und reicht genau drei Anfragen an den Schaltdienst weiter.

const PCCTL = "http://host.docker.internal:8791";

// Nur der Besitzer darf, egal wer sonst ein Konto hat oder durch die Cloudflare-Pforte kommt.
function requireOwner(e) {
  const want = String($os.getenv("PC_OWNER_EMAIL") || "").trim().toLowerCase();
  const have = String(e.auth ? e.auth.getString("email") : "").trim().toLowerCase();
  if (!want || have !== want) throw new ForbiddenError("Diese Seite ist nur für den Besitzer des PCs.");
}

function call(method, path) {
  let res;
  try {
    res = $http.send({ url: PCCTL + path, method: method, headers: { "X-Token": $os.getenv("PCCTL_TOKEN") || "" }, timeout: 30 });
  } catch (err) {
    throw new ApiError(502, "Der Schaltdienst auf dem NUC antwortet nicht.");
  }
  if (res.statusCode === 503) throw new ApiError(503, "Die PC-Verwaltung ist auf dem NUC noch nicht eingerichtet.");
  if (res.statusCode === 429) throw new ApiError(429, "Bitte einen Moment warten.");
  if (res.statusCode !== 200) throw new ApiError(502, (res.json && res.json.error) || "Das hat nicht geklappt.");
  return res.json || {};
}

function log(e, what) {
  console.log("pc: " + what + " durch " + e.auth.getString("email"));
}

function status(e) {
  requireOwner(e);
  return e.json(200, { on: !!call("GET", "/status").on });
}

function wake(e) {
  requireOwner(e);
  log(e, "einschalten");
  call("POST", "/wake");
  return e.json(200, { ok: true });
}

function shutdown(e) {
  requireOwner(e);
  // Die Seite fragt nach; der Server verlangt die Bestätigung zusätzlich im Aufruf.
  const body = e.requestInfo().body || {};
  if (body.confirm !== "herunterfahren") throw new BadRequestError("Bestätigung fehlt.");
  log(e, "herunterfahren");
  call("POST", "/shutdown");
  return e.json(200, { ok: true });
}

// Ohne Anmeldung, verrät nur ja/nein: Wurde der PC in den letzten 10 Minuten über die Seite geweckt?
// Der PC fragt das nach dem Start (scripts/windows/claude-remote-start.ps1) und macht Claude nur dann
// von außen erreichbar. Wer den PC am Knopf einschaltet, bekommt also kein Remote Control.
function woken(e) {
  let ago = null;
  try { ago = call("GET", "/status").woke_ago; } catch (err) {}
  return e.json(200, { recent: typeof ago === "number" && ago < 600 });
}

module.exports = { status, wake, shutdown, woken };
