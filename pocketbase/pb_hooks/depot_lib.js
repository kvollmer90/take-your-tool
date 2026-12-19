/// <reference path="../pb_data/types.d.ts" />
// Gemeinsamer Code für das Depot. Wird von depot.pb.js per require() geladen.
//
// Kurse kommen von Lang & Schwarz (ls-tc.de), dem Handelsplatz hinter Trade Republic. Das ist keine
// offizielle Schnittstelle, sondern die der Website: Sie kann sich ändern oder ausfallen. Deshalb:
//   - Abruf nur hier auf dem Server, nie aus dem Browser
//   - Kurse werden nur kurz im Arbeitsspeicher gehalten (nichts davon landet in der Datenbank)
//   - fällt die Quelle aus, gibt es den letzten bekannten Stand mit dem Hinweis "veraltet"
// Es werden keine Bank-Zugangsdaten gespeichert und es gibt keine Verbindung zu einem Depot.

const LS = "https://www.ls-tc.de/_rpc/json";
const UA = "take-your-tool-depot/1.0 (privates Depot-Tool)";
const QUOTE_TTL = 2 * 60e3; // aktueller Kurs und Tagesverlauf: 2 Minuten
const HIST_TTL = 6 * 3600e3; // Tageskurse der Vergangenheit: 6 Stunden
const OLD_TTL = 7 * 24 * 3600e3; // Tageskurse längst verkaufter Werte: 7 Tage
const TYPES = ["buy", "sell", "div", "tax", "deposit", "withdraw", "interest", "bonus", "other"];
const FAIL_WAIT = 60e3; // nach einem Fehler so lange nicht erneut fragen
const DAY = 86400e3;
const MAX_PLAN_TX = 400; // höchstens so viele Sparplan-Käufe je Aufruf nachtragen

function list(goSlice) {
  const out = [];
  for (let i = 0; i < goSlice.length; i++) out.push(goSlice[i]);
  return out;
}

function pad(n) {
  return (n < 10 ? "0" : "") + n;
}

// Datum als "2026-12-19" in der Zeitzone des Servers (TZ=Europe/Berlin)
function localDate(d) {
  return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
}

// "2026-12-19" <-> Tageszahl (Tage seit 1970, in UTC gerechnet)
function dayOf(s) {
  const p = String(s).split("-");
  return Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY);
}
function dateOf(day) {
  const d = new Date(day * DAY);
  return d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
}

// ---------- Lang & Schwarz ----------

function lsGet(path) {
  const res = $http.send({
    url: LS + path,
    method: "GET",
    timeout: 12,
    headers: { "User-Agent": UA, Accept: "application/json" },
  });
  if (res.statusCode !== 200) throw new Error("HTTP " + res.statusCode);
  return res.json;
}

function storeGet(app, key) {
  try {
    const raw = app.store().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}
function storeSet(app, key, v) {
  app.store().set(key, JSON.stringify({ t: Date.now(), v: v }));
}

function seriesData(json, name) {
  const s = json && json.series && json.series[name];
  const out = [];
  if (!s || !s.data) return out;
  for (let i = 0; i < s.data.length; i++) {
    const p = s.data[i];
    if (p && p[1] > 0) out.push([p[0], p[1]]);
  }
  return out;
}

function prevClose(json) {
  const lines = (json && json.info && json.info.plotlines) || [];
  for (let i = 0; i < lines.length; i++) if (lines[i].id === "previousDay") return lines[i].value;
  return null;
}

// Tageskurse zu [[Tageszahl, Kurs], ...], je Tag ein Wert
function toDays(points) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const day = Math.floor(points[i][0] / DAY);
    if (out.length && out[out.length - 1][0] === day) out[out.length - 1][1] = points[i][1];
    else out.push([day, points[i][1]]);
  }
  return out;
}

// Holt für ein Wertpapier, was gebraucht wird: opt.quote = Tagesverlauf (intra) und Vortagesschluss (prev),
// opt.hist = Tageskurse; opt.histTtl = wie lange die Tageskurse gelten.
// Antwort: { intra, prev, hist, t, stale }
function load(app, lsId, opt) {
  const id = parseInt(lsId, 10);
  if (!id) return { intra: [], prev: null, hist: [], t: 0, stale: false };
  const kq = "depot:q:" + id, kh = "depot:h:" + id, kf = "depot:f:" + id;
  let q = storeGet(app, kq);
  let h = storeGet(app, kh);
  const now = Date.now();
  const needQ = opt.quote && (!q || now - q.t > QUOTE_TTL);
  const needH = opt.hist && (!h || now - h.t > (opt.histTtl || HIST_TTL));
  let stale = false;
  if (needQ || needH) {
    const failed = storeGet(app, kf);
    if (failed && now - failed.t < FAIL_WAIT) {
      stale = true;
    } else {
      try {
        const series = needH ? "intraday,history" : "intraday";
        const json = lsGet("/instrument/chart/dataForInstrument?instrumentId=" + id + "&marketId=1&quotetype=mid&series=" + series + "&localeId=2");
        const qv = { intra: seriesData(json, "intraday"), prev: prevClose(json) };
        storeSet(app, kq, qv);
        q = { t: now, v: qv };
        if (needH) {
          const hv = toDays(seriesData(json, "history"));
          if (!hv.length) throw new Error("keine Tageskurse");
          storeSet(app, kh, hv);
          h = { t: now, v: hv };
        }
      } catch (err) {
        console.log("[depot] Kursabruf für " + id + " fehlgeschlagen: " + err);
        storeSet(app, kf, 1);
        stale = true;
      }
    }
  }
  return {
    intra: opt.quote && q ? q.v.intra : [],
    prev: opt.quote && q ? q.v.prev : null,
    hist: opt.hist && h ? h.v : [],
    t: q ? q.t : 0,
    stale: stale,
  };
}

function lsSearch(q) {
  const res = lsGet("/.lstc/instrument/search/main?q=" + encodeURIComponent(q) + "&localeId=2");
  const out = [];
  for (let i = 0; i < (res || []).length && out.length < 12; i++) {
    const r = res[i];
    if (!r || !r.instrumentId || !r.isin) continue;
    out.push({
      ls_id: r.instrumentId,
      isin: String(r.isin),
      wkn: String(r.wkn || ""),
      name: String(r.displayname || r.isin),
      kind: String(r.categoryName || ""),
    });
  }
  return out;
}

// ---------- Endpunkte ----------

// GET /api/depot/search?q=...  Suche nach ISIN, WKN oder Name
function search(e) {
  const q = String(e.request.url.query().get("q") || "").trim().slice(0, 60);
  if (q.length < 2) return e.json(200, { items: [] });
  let items;
  try {
    items = lsSearch(q);
  } catch (err) {
    console.log("[depot] Suche fehlgeschlagen: " + err);
    throw new ApiError(502, "Die Kursquelle antwortet gerade nicht. Bitte später noch einmal versuchen.");
  }
  return e.json(200, { items: items });
}

// POST /api/depot/assets { isin, name?, kind? }  legt ein Wertpapier für den angemeldeten Nutzer an
// (oder gibt das vorhandene zurück). Mit name (aus einem Export) wird es auch dann angelegt, wenn
// Lang & Schwarz die ISIN nicht (mehr) kennt; dann gibt es dafür keine Kurse.
function addAsset(e) {
  const body = e.requestInfo().body || {};
  const isin = String(body.isin || "").trim().toUpperCase();
  const name = String(body.name || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin)) throw new BadRequestError("Das ist keine gültige ISIN.");
  try {
    const have = e.app.findFirstRecordByFilter("depot_assets", "owner = {:o} && isin = {:i}", { o: e.auth.id, i: isin });
    return e.json(200, assetOut(have));
  } catch (_) {}
  let hit = null;
  try {
    const items = lsSearch(isin);
    for (const it of items) if (it.isin.toUpperCase() === isin) { hit = it; break; }
  } catch (err) {
    console.log("[depot] Suche fehlgeschlagen: " + err);
    throw new ApiError(502, "Die Kursquelle antwortet gerade nicht. Bitte später noch einmal versuchen.");
  }
  if (!hit && !name) throw new BadRequestError("Zu dieser ISIN gibt es bei Lang & Schwarz keinen Kurs.");
  const rec = new Record(e.app.findCollectionByNameOrId("depot_assets"));
  rec.set("owner", e.auth.id);
  rec.set("isin", isin);
  rec.set("wkn", hit ? hit.wkn : "");
  rec.set("name", name || hit.name.slice(0, 120));
  rec.set("kind", (hit ? hit.kind : String(body.kind || "")).slice(0, 40));
  rec.set("ls_id", hit ? hit.ls_id : 0);
  e.app.save(rec);
  return e.json(200, assetOut(rec));
}

function assetOut(a) {
  return {
    id: a.id,
    isin: a.getString("isin"),
    wkn: a.getString("wkn"),
    name: a.getString("name"),
    kind: a.getString("kind"),
    ter: a.getFloat("ter"),
    dist: a.getString("dist"),
    noquote: !a.getInt("ls_id"),
  };
}

function txOut(t) {
  return {
    id: t.id,
    asset: t.getString("asset"),
    date: t.getString("date"),
    type: t.getString("type"),
    qty: t.getFloat("qty"),
    price: t.getFloat("price"),
    amount: t.getFloat("amount"),
    fee: t.getFloat("fee"),
    tax: t.getFloat("tax"),
    plan: t.getString("plan"),
    note: t.getString("note"),
  };
}

function planOut(p) {
  return {
    id: p.id,
    asset: p.getString("asset"),
    amount: p.getFloat("amount"),
    interval: p.getString("interval"),
    start: p.getString("start"),
    end: p.getString("end"),
    active: p.getBool("active"),
    done_until: p.getString("done_until"),
    next: nextDue(p),
  };
}

// ---------- Sparpläne ----------

function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

// Alle Ausführungstage eines Plans ab "from" (Tageszahl) bis einschließlich "to", höchstens "max" Stück
function dueDays(interval, start, from, to, max) {
  const out = [];
  const s = dayOf(start);
  if (interval === "weekly" || interval === "biweekly") {
    const step = interval === "weekly" ? 7 : 14;
    let d = s;
    if (from > s) d = s + Math.ceil((from - s) / step) * step;
    for (; d <= to && out.length < max; d += step) out.push(d);
    return out;
  }
  const sd = new Date(s * DAY);
  let y = sd.getUTCFullYear(), m = sd.getUTCMonth();
  const dom = sd.getUTCDate();
  for (let guard = 0; guard < 2400 && out.length < max; guard++) {
    const days = interval === "twice" ? [2, 16] : [Math.min(dom, daysInMonth(y, m))];
    let past = false;
    for (const dd of days) {
      const d = Math.floor(Date.UTC(y, m, dd) / DAY);
      if (d > to) { past = true; break; }
      if (d >= s && d >= from && out.length < max) out.push(d);
    }
    if (past) break;
    m += interval === "quarterly" ? 3 : 1;
    while (m > 11) { m -= 12; y++; }
  }
  return out;
}

function nextDue(p) {
  if (!p.getBool("active")) return "";
  const done = p.getString("done_until");
  const from = done ? dayOf(done) + 1 : dayOf(p.getString("start"));
  const d = dueDays(p.getString("interval"), p.getString("start"), from, from + 800, 1);
  if (!d.length) return "";
  const end = p.getString("end");
  if (end && d[0] > dayOf(end)) return "";
  return dateOf(d[0]);
}

// Trägt für einen Plan die fälligen Käufe ein. Kurs: der Tageskurs des Ausführungstags, an Wochenenden
// und Feiertagen der des nächsten Handelstags. Gibt es den Kurs noch nicht, wartet der Kauf bis zum nächsten Aufruf.
function runPlan(app, plan, asset, hist, today) {
  if (!plan.getBool("active") || !hist.length) return 0;
  const done = plan.getString("done_until");
  const from = done ? dayOf(done) + 1 : dayOf(plan.getString("start"));
  let to = today;
  const end = plan.getString("end");
  if (end && dayOf(end) < to) to = dayOf(end);
  const due = dueDays(plan.getString("interval"), plan.getString("start"), from, to, MAX_PLAN_TX);
  if (!due.length) return 0;
  const col = app.findCollectionByNameOrId("depot_tx");
  const amount = plan.getFloat("amount");
  let made = 0, hi = 0;
  for (const d of due) {
    while (hi < hist.length && hist[hi][0] < d) hi++;
    if (hi >= hist.length) break; // noch kein Kurs für diesen Tag
    const price = hist[hi][1];
    const date = dateOf(d);
    const t = new Record(col);
    t.set("owner", plan.getString("owner"));
    t.set("asset", asset.id);
    t.set("date", date);
    t.set("type", "buy");
    t.set("qty", Math.round((amount / price) * 1e6) / 1e6);
    t.set("price", price);
    t.set("amount", -amount);
    t.set("plan", plan.id);
    t.set("note", "Sparplan");
    try {
      app.save(t);
      made++;
    } catch (err) {
      // gleicher Tag schon eingetragen (zwei Aufrufe gleichzeitig): einfach weiter
    }
    plan.set("done_until", date);
    app.save(plan);
  }
  return made;
}

// ---------- Übersicht ----------

// GET /api/depot/overview  alles für die Seite: Wertpapiere mit Kurs und Tageskursen, Käufe, Sparpläne
function overview(e) {
  const app = e.app;
  const uid = e.auth.id;
  const assets = list(app.findRecordsByFilter("depot_assets", "owner = {:o}", "name", 0, 0, { o: uid }));
  const plans = list(app.findRecordsByFilter("depot_plans", "owner = {:o}", "created", 0, 0, { o: uid }));
  let txs = list(app.findRecordsByFilter("depot_tx", "owner = {:o}", "date,@rowid", 0, 0, { o: uid }));
  const today = dayOf(localDate(new Date()));

  // Von wann bis wann werden Tageskurse je Wertpapier gebraucht, und liegt es noch im Depot?
  const first = {}, lastDay = {}, qty = {};
  const note = (assetId, date) => {
    if (!date) return;
    const d = dayOf(date);
    if (first[assetId] === undefined || d < first[assetId]) first[assetId] = d;
    if (lastDay[assetId] === undefined || d > lastDay[assetId]) lastDay[assetId] = d;
  };
  for (const t of txs) {
    const ty = t.getString("type"), aid = t.getString("asset");
    if (!aid || (ty !== "buy" && ty !== "sell")) continue;
    note(aid, t.getString("date"));
    qty[aid] = (qty[aid] || 0) + (ty === "buy" ? 1 : -1) * t.getFloat("qty");
  }
  const planned = {};
  for (const p of plans) if (p.getBool("active")) { planned[p.getString("asset")] = true; note(p.getString("asset"), p.getString("start")); }

  const data = {};
  let made = 0;
  for (const a of assets) {
    const held = (qty[a.id] || 0) > 1e-9 || !!planned[a.id];
    const d = load(app, a.getInt("ls_id"), { quote: held, hist: first[a.id] !== undefined, histTtl: held ? HIST_TTL : OLD_TTL });
    // heutigen Kurs an die Tageskurse hängen, damit Kurve und Sparplan den neuesten Stand haben
    const hist = d.hist.slice();
    const last = d.intra.length ? d.intra[d.intra.length - 1] : null;
    if (last && hist.length) {
      const ld = Math.floor(last[0] / DAY);
      if (hist[hist.length - 1][0] === ld) hist[hist.length - 1] = [ld, last[1]];
      else if (hist[hist.length - 1][0] < ld) hist.push([ld, last[1]]);
    }
    data[a.id] = { d: d, hist: hist, last: last, held: held };
    for (const p of plans) {
      if (p.getString("asset") !== a.id) continue;
      try {
        made += runPlan(app, p, a, hist, today);
      } catch (err) {
        console.log("[depot] Sparplan " + p.id + ": " + err);
      }
    }
  }
  if (made) txs = list(app.findRecordsByFilter("depot_tx", "owner = {:o}", "date,@rowid", 0, 0, { o: uid }));

  const outAssets = assets.map((a) => {
    const x = data[a.id];
    const o = assetOut(a);
    const h = x.hist;
    const lastH = h.length ? h[h.length - 1] : null;
    o.price = x.last ? x.last[1] : lastH ? lastH[1] : null;
    o.ts = x.last ? x.last[0] : lastH ? lastH[0] * DAY : 0;
    o.prev = x.d.prev != null ? x.d.prev : h.length > 1 ? h[h.length - 2][1] : null;
    o.stale = x.d.stale;
    // Tageskurse nur für die Zeit mitschicken, in der das Wertpapier im Depot lag
    const from = first[a.id] === undefined ? Infinity : first[a.id] - 10;
    const to = x.held ? Infinity : lastDay[a.id] + 5;
    o.hist = h.filter((p) => p[0] >= from && p[0] <= to);
    return o;
  });

  return e.json(200, {
    now: Date.now(),
    today: dateOf(today),
    source: "Lang & Schwarz",
    assets: outAssets,
    tx: txs.map(txOut),
    plans: plans.map(planOut),
  });
}

// GET /api/depot/intraday  Kursverlauf von heute je Wertpapier im Bestand, für die Tagesansicht der Kurve
function intraday(e) {
  const uid = e.auth.id;
  const qty = {};
  for (const t of list(e.app.findRecordsByFilter("depot_tx", "owner = {:o} && asset != '' && (type = 'buy' || type = 'sell')", "", 0, 0, { o: uid }))) {
    const aid = t.getString("asset");
    qty[aid] = (qty[aid] || 0) + (t.getString("type") === "buy" ? 1 : -1) * t.getFloat("qty");
  }
  const assets = list(e.app.findRecordsByFilter("depot_assets", "owner = {:o}", "", 0, 0, { o: uid }));
  const out = {};
  for (const a of assets) {
    if (!((qty[a.id] || 0) > 1e-9)) continue;
    const d = load(e.app, a.getInt("ls_id"), { quote: true });
    // auf 5-Minuten-Schritte ausdünnen
    const pts = [];
    let slot = -1;
    for (const p of d.intra) {
      const s = Math.floor(p[0] / 300e3);
      if (s === slot) pts[pts.length - 1] = p;
      else { pts.push(p); slot = s; }
    }
    out[a.id] = { prev: d.prev, points: pts };
  }
  return e.json(200, { now: Date.now(), series: out });
}

// POST /api/depot/import { rows: [...] }  viele Buchungen auf einmal, z. B. aus dem Export der Bank.
// Jede Zeile: { ext_id, date, type, isin?, qty, price, amount, fee, tax, note }. Die Wertpapiere müssen schon
// angelegt sein (POST /api/depot/assets). Zeilen mit bekannter ext_id werden übersprungen, so dass derselbe
// Export gefahrlos noch einmal eingelesen werden kann. Hat ein Sparplan im Tool einen Kauf schon selbst
// eingetragen, ersetzt ihn der echte Kauf aus dem Export.
function importRows(e) {
  const app = e.app, uid = e.auth.id;
  const rows = (e.requestInfo().body || {}).rows;
  if (!rows || !rows.length) throw new BadRequestError("Keine Zeilen.");
  if (rows.length > 500) throw new BadRequestError("Höchstens 500 Zeilen je Aufruf.");
  const assetId = {};
  for (const a of list(app.findRecordsByFilter("depot_assets", "owner = {:o}", "", 0, 0, { o: uid }))) assetId[a.getString("isin")] = a.id;
  const num = (v) => { const n = Number(v); return isFinite(n) ? n : 0; };
  const clean = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const type = String(r.type || ""), date = String(r.date || ""), isin = String(r.isin || "").toUpperCase();
    if (TYPES.indexOf(type) < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestError("Zeile " + (i + 1) + " ist unvollständig.");
    if (isin && !assetId[isin]) throw new BadRequestError("Wertpapier " + isin + " ist noch nicht angelegt.");
    const trade = type === "buy" || type === "sell";
    if (trade && (!isin || !(num(r.qty) > 0) || num(r.price) < 0)) throw new BadRequestError("Zeile " + (i + 1) + " ist unvollständig.");
    clean.push({
      ext_id: String(r.ext_id || "").slice(0, 80), date: date, type: type, asset: isin ? assetId[isin] : "",
      qty: trade ? num(r.qty) : 0, price: trade ? num(r.price) : 0, amount: num(r.amount),
      fee: Math.max(0, num(r.fee)), tax: num(r.tax), note: String(r.note || "").slice(0, 200), plan: !!r.plan,
    });
  }
  const col = app.findCollectionByNameOrId("depot_tx");
  let added = 0, skipped = 0, replaced = 0, failure = null;
  try {
   app.runInTransaction((tx) => {
    try {
      for (const r of clean) {
        if (r.ext_id) {
          let have = null;
          try { have = tx.findFirstRecordByFilter("depot_tx", "owner = {:o} && ext_id = {:x}", { o: uid, x: r.ext_id }); } catch (_) {}
          if (have) { skipped++; continue; }
        }
        if (r.plan && r.asset) {
          // vom Sparplan des Tools geschätzter Kauf rund um denselben Tag: weg damit, der echte kommt jetzt
          const d = dayOf(r.date);
          const guess = list(tx.findRecordsByFilter("depot_tx", "owner = {:o} && asset = {:a} && plan != '' && ext_id = '' && date >= {:f} && date <= {:t}", "date", 1, 0,
            { o: uid, a: r.asset, f: dateOf(d - 4), t: dateOf(d + 4) }));
          if (guess.length) { tx.delete(guess[0]); replaced++; }
        }
        const t = new Record(col);
        t.set("owner", uid);
        if (r.asset) t.set("asset", r.asset);
        t.set("date", r.date);
        t.set("type", r.type);
        t.set("qty", r.qty);
        t.set("price", r.price);
        t.set("amount", r.amount);
        t.set("fee", r.fee);
        t.set("tax", r.tax);
        t.set("ext_id", r.ext_id);
        t.set("note", r.note);
        tx.save(t);
        added++;
      }
    } catch (err) {
      failure = err;
      throw err;
    }
   });
  } catch (err) {
    if (!failure) failure = err;
  }
  if (failure) throw new BadRequestError("Einlesen fehlgeschlagen: " + failure);
  return e.json(200, { added: added, skipped: skipped, replaced: replaced });
}

module.exports = { search, addAsset, overview, intraday, importRows };
