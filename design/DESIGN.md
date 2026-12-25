# DESIGN.md – Gestaltungsvorgabe „Glas im iOS-Stil“

Stand: 25.12.2026, Runde 4 (Farben und Glanz zurückgenommen). Von Koni am 25.12.2026 abgenommen („so ist gut, überall einbauen“).
Gilt für alle Seiten unter take-your-tool.com: Startseite, Backgammon, Wetter, Quiz, Depot, private Seiten.

Die lauffähige Vorlage ist `design/muster.html`. Das CSS in diesem Text ist wörtlich daraus übernommen. Wenn Text und Vorlage sich widersprechen, gilt die Vorlage.

## 1. Die Idee in fünf Sätzen

1. Jede Seite hat einen **Untergrund** mit farbigen Formen, der fest steht.
2. Darüber gleiten **Glasflächen**: Kacheln und Karten. Sie zeigen den Untergrund unscharf und nur leicht kräftiger.
3. Glas hat immer vier Dinge: eine feine **Lichtkante** am Rand, einen schwachen **Lichtfleck**, der dem Finger folgt, einen Hauch Licht am unteren Rand und einen tiefen weichen **Schatten**. Die Tiefe kommt vor allem aus dem Schatten, nicht aus dem Glanz.
4. Auf dem Glas liegen Bedienteile, die entweder **erhaben** (Knöpfe, Antwortzeilen) oder **vertieft** (Eingabefeld, Schalter-Bahn, Auswahl-Leiste) sind.
5. Blau ist die einzige Signalfarbe für „Hauptaktion“ und „gewählt“. Jedes Werkzeug hat dazu eine eigene Kennfarbe, die nur sein Symbol und seine Kachel tönt.

## 2. Entscheidungen von Koni (25.12.2026)

- **Hell und Dunkel richten sich nach der Einstellung des Geräts.** Das gilt für alle Seiten.
- **Bunt nur in ausgewählten Werkzeugen, vorerst nur im Quiz.** Das Quiz ist immer bunt, egal wie das Gerät eingestellt ist.
- **Keine untere Leiste.** Man muss nicht zwischen den Werkzeugen springen können. Jede Unterseite hat nur einen schwebenden Zurück-Knopf zur Startseite. Die Startseite selbst hat keinen.
- **Glas klar, aber alles andere dezent:** Koni fand kräftige Hintergrundfarben „zu grell“ und starken Glanz „zu wenig subtil“. Deshalb gedeckte Untergründe, nur schwache Glanzlichter, leicht getönte Kacheln. Im Zweifel die ruhigere Variante wählen.
- Eine Auswahl Hell/Dunkel/Bunt für den Nutzer gibt es auf den echten Seiten nicht. Der Umschalter oben in der Vorlage ist nur zum Ansehen da.

## 3. Technische Grundregeln

- Nur HTML, CSS und wenig JavaScript. Keine Bibliotheken, keine Schriften aus dem Netz, keine Bilder für das Glas.
- Hauptgerät ist iPhone Safari. Alles muss dort ohne Zugaben gut aussehen. Danach am PC prüfen.
- Keine Symbole, Logos oder Bilder von Apple. Symbole sind eigene einfache SVG-Zeichnungen.
- **Glas nie auf Glas.** Nur die äußerste Fläche (Kachel, Karte, Zurück-Knopf) bekommt die Klasse `glass`. Alles darin nutzt die Füllungen `--raised` oder `--well`.
- Höchstens etwa zehn Glasflächen gleichzeitig im sichtbaren Bereich. Lange Listen sind **eine** Glaskarte mit Zeilen, nicht viele Glaskarten.
- Keine echten Daten (Depotwerte, Namen, Adressen) in Muster- oder Testseiten.

## 4. Grundgerüst jeder Seite

```html
<!DOCTYPE html>
<html lang="de" data-bg="hell">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <script>
  /* Hell oder Dunkel nach Einstellung des Geräts, noch vor dem ersten Bild */
  (function(){
    var m=matchMedia('(prefers-color-scheme: dark)'), root=document.documentElement;
    function apply(){root.dataset.bg=m.matches?'dunkel':'hell';}
    (m.addEventListener?m.addEventListener('change',apply):m.addListener(apply));
    apply();
  })();
  </script>
</head>
<body>
  <div class="wall" aria-hidden="true"></div>          <!-- fester Untergrund -->
  <div class="topbar"><div>
    <a class="back glass" href="/" aria-label="Zurück zur Startseite">
      <svg viewBox="0 0 11 19" fill="none"><path d="M9 2 2 9.5 9 17" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </a>
  </div></div>
  <main class="page"> … Glasflächen … </main>
</body>
</html>
```

- **Quiz (bunt):** `<html lang="de" data-bg="farbig">` schreiben und das `<script>` im Kopf weglassen.
- **Startseite:** den Block `topbar` weglassen.
- Das Skript muss im Kopf (`<head>`) stehen, damit die Seite nicht erst hell aufblitzt.
- `viewport-fit=cover` fehlt in der Vorlage absichtlich (sie wird in der Claude-App angezeigt). Auf den echten Seiten gehört es hinein.

## 5. Farben und Glas-Rezept (CSS-Variablen)

Diesen Block unverändert übernehmen (jede Seite ist eine einzelne Datei unter eigener Adresse, deshalb steht das CSS in jeder `index.html` selbst).

```css
:root{
  --font:-apple-system,BlinkMacSystemFont,"SF Pro Text","SF Pro Display","Segoe UI Variable Text","Segoe UI",system-ui,Roboto,"Helvetica Neue",Arial,sans-serif;
  --r-card:32px; --r-tile:30px; --r-row:20px; --r-pill:999px;
  --blur:18px; --sat:150%;
  --ease:cubic-bezier(.3,.7,.3,1);
  --spring:cubic-bezier(.3,1.5,.5,1);
}

/* Bunt (fürs Quiz): weißer Text, klares, leicht abgedunkeltes Glas */
[data-bg="farbig"]{
  color-scheme:dark;
  --text:#fff; --text-2:rgba(255,255,255,.86); --text-shadow:0 1px 2px rgba(10,5,40,.32);
  --accent:#1a74e8; --accent-hi:#4a98f0; --accent-text:#fff;
  --glass-fill:rgba(18,12,66,.22); --bright:1.02; --spec:.1;
  --glass-sheen:linear-gradient(180deg,rgba(255,255,255,.09),rgba(255,255,255,.02) 38%,rgba(255,255,255,0) 62%,rgba(255,255,255,.03));
  --rim:linear-gradient(140deg,rgba(255,255,255,.5),rgba(255,255,255,.12) 26%,rgba(255,255,255,.04) 58%,rgba(255,255,255,.28));
  --glass-inner:inset 0 1px 1px rgba(255,255,255,.22),inset 0 -12px 20px -18px rgba(255,255,255,.16);
  --glass-shadow:0 2px 4px rgba(8,4,40,.18),0 18px 40px -8px rgba(8,4,40,.45),0 44px 80px -30px rgba(8,4,40,.55);
  --well:rgba(6,4,40,.28); --well-shadow:inset 0 2px 5px rgba(4,2,30,.42),inset 0 0 0 .5px rgba(0,0,0,.14),0 1px 0 rgba(255,255,255,.2);
  --raised:rgba(255,255,255,.18); --raised-shadow:inset 0 1px 0 rgba(255,255,255,.26),inset 0 0 0 .5px rgba(255,255,255,.14),0 4px 12px rgba(8,4,40,.22);
  --thumb:rgba(255,255,255,.34); --hair:rgba(255,255,255,.2);
  --ta:.2; --tb:.04;
}
/* Hell: dunkler Text, milchig-klares Glas */
[data-bg="hell"]{
  color-scheme:light;
  --text:#16161a; --text-2:rgba(50,50,62,.82); --text-shadow:none;
  --accent:#1670e0; --accent-hi:#4594ee; --accent-text:#005fd0;
  --glass-fill:rgba(255,255,255,.44); --bright:1.02; --spec:.3;
  --glass-sheen:linear-gradient(180deg,rgba(255,255,255,.35),rgba(255,255,255,.05) 42%,rgba(255,255,255,0) 62%,rgba(255,255,255,.15));
  --rim:linear-gradient(140deg,rgba(255,255,255,.95),rgba(255,255,255,.5) 28%,rgba(255,255,255,.2) 60%,rgba(255,255,255,.75));
  --glass-inner:inset 0 1px 1px rgba(255,255,255,.8),inset 0 -12px 20px -18px rgba(255,255,255,.45);
  --glass-shadow:0 0 0 .5px rgba(40,50,110,.1),0 2px 4px rgba(40,50,110,.07),0 18px 38px -8px rgba(40,50,110,.24),0 44px 80px -30px rgba(40,50,110,.34);
  --well:rgba(90,96,130,.15); --well-shadow:inset 0 2px 5px rgba(40,50,110,.2),inset 0 0 0 .5px rgba(40,50,110,.1),0 1px 0 rgba(255,255,255,.95);
  --raised:rgba(255,255,255,.72); --raised-shadow:inset 0 1px 0 #fff,inset 0 0 0 .5px rgba(40,50,110,.08),0 4px 12px rgba(40,50,110,.14);
  --thumb:#fff; --hair:rgba(50,50,70,.16);
  --ta:.2; --tb:.04;
}
/* Dunkel: weißer Text, rauchiges Glas, Farben leuchten durch */
[data-bg="dunkel"]{
  color-scheme:dark;
  --text:#fff; --text-2:rgba(235,235,245,.76); --text-shadow:none;
  --accent:#1a74e8; --accent-hi:#4a98f0; --accent-text:#74b4f5;
  --glass-fill:rgba(24,24,34,.44); --bright:1.05; --spec:.06;
  --glass-sheen:linear-gradient(180deg,rgba(255,255,255,.06),rgba(255,255,255,.01) 38%,rgba(255,255,255,0) 62%,rgba(255,255,255,.02));
  --rim:linear-gradient(140deg,rgba(255,255,255,.36),rgba(255,255,255,.08) 26%,rgba(255,255,255,.03) 58%,rgba(255,255,255,.18));
  --glass-inner:inset 0 1px 1px rgba(255,255,255,.13),inset 0 -12px 20px -18px rgba(255,255,255,.08);
  --glass-shadow:0 2px 4px rgba(0,0,0,.4),0 18px 40px -8px rgba(0,0,0,.7),0 44px 80px -30px rgba(0,0,0,.9);
  --well:rgba(0,0,0,.38); --well-shadow:inset 0 2px 5px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.1);
  --raised:rgba(255,255,255,.11); --raised-shadow:inset 0 1px 0 rgba(255,255,255,.26),inset 0 0 0 .5px rgba(255,255,255,.08),0 4px 12px rgba(0,0,0,.4);
  --thumb:rgba(255,255,255,.24); --hair:rgba(255,255,255,.14);
  --ta:.2; --tb:.04;
}
```

Was die Variablen bedeuten:

| Variable | Wofür |
|---|---|
| `--text`, `--text-2` | Haupttext und Nebentext |
| `--accent`, `--accent-hi` | Blau für Hauptknopf, gewählte Antwort, Fortschritt (unten dunkler, oben heller) |
| `--accent-text` | Blau als Textfarbe (z. B. Links); nie `--accent` direkt als Textfarbe |
| `--glass-fill` | Grundtönung des Glases; kleinere Deckkraft = klareres Glas |
| `--blur`, `--sat`, `--bright` | Unschärfe, Farbkraft und Aufhellung dessen, was hinter dem Glas liegt |
| `--rim` | Lichtkante |
| `--spec` | Stärke des Lichtflecks (0 bis 1) |
| `--glass-sheen` | sanfter Lichtverlauf über die Fläche |
| `--glass-inner` | feines Licht an Ober- und Unterkante; bewusst schwach |
| `--glass-shadow` | Schatten unter dem Glas |
| `--raised`, `--raised-shadow` | erhabene Teile auf dem Glas |
| `--well`, `--well-shadow` | vertiefte Teile auf dem Glas |
| `--thumb` | Schieber der Auswahl-Leiste |
| `--hair` | haarfeine Trennlinien |
| `--ta`, `--tb` | Stärke der Farbtönung einer Kachel (oben links, unten rechts) |

Grün nur für „an“ und „richtig“ (`#2fae52` → `#45c768`), Rot nur für „falsch“ und Löschen (`#ff6259` → `#ff3b30`).

### Grundregeln für alle Elemente

```css
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{
  margin:0; font-family:var(--font); font-size:17px; line-height:1.3; letter-spacing:-.01em;
  color:var(--text); background:#000; -webkit-font-smoothing:antialiased;
  -webkit-tap-highlight-color:transparent;
}
button,input{font:inherit;color:inherit;letter-spacing:inherit}
button{border:0;background:none;padding:0;cursor:pointer}
h1,h2,h3,p{margin:0}
:focus-visible{outline:3px solid var(--accent-hi);outline-offset:3px}
```

### Die Glasfläche

```css
.glass{
  position:relative; isolation:isolate;
  background:var(--glass-fill);
  -webkit-backdrop-filter:blur(var(--blur)) saturate(var(--sat)) brightness(var(--bright));
  backdrop-filter:blur(var(--blur)) saturate(var(--sat)) brightness(var(--bright));
  box-shadow:var(--glass-shadow),var(--glass-inner);
  text-shadow:var(--text-shadow);
}
/* Lichtkante: heller Rand, oben links und unten rechts am stärksten */
.glass::before{
  content:""; position:absolute; inset:0; border-radius:inherit; padding:1px; z-index:-1; pointer-events:none;
  background:var(--rim);
  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);
  -webkit-mask-composite:xor; mask-composite:exclude;
}
/* Glanz: Lichtfleck (folgt dem Finger) über einem sanften Verlauf */
.glass::after{
  content:""; position:absolute; inset:0; border-radius:inherit; z-index:-1; pointer-events:none;
  background:
    radial-gradient(70% 60% at var(--mx,16%) var(--my,0%),rgba(255,255,255,var(--spec)),transparent 70%),
    var(--glass-sheen);
}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){
  [data-bg="farbig"] .glass{background-color:rgba(40,28,110,.9)}
  [data-bg="hell"] .glass{background-color:rgba(255,255,255,.94)}
  [data-bg="dunkel"] .glass{background-color:rgba(30,30,38,.95)}
}
@media (prefers-reduced-transparency:reduce){
  [data-bg="farbig"] .glass{background-color:rgba(40,28,110,.92)}
  [data-bg="hell"] .glass{background-color:rgba(255,255,255,.95)}
  [data-bg="dunkel"] .glass{background-color:rgba(30,30,38,.96)}
}
```

Wichtig:
- `.glass` bekommt seinen `border-radius` über die Baustein-Klasse (Kachel, Karte …).
- Kein `overflow:hidden` auf `.glass`, sonst verschwindet der Schatten.
- `::before` und `::after` sind belegt.
- Die Zeile `-webkit-mask-composite:xor` nicht entfernen, sonst überdeckt die Lichtkante die ganze Fläche.

### Lichtfleck folgt dem Finger

Ohne dieses Skript steht der Lichtfleck fest oben links; das ist auch in Ordnung.

```js
document.querySelectorAll('.glass').forEach(function(el){
  el.addEventListener('pointermove',function(e){
    var r=el.getBoundingClientRect();
    el.style.setProperty('--mx',((e.clientX-r.left)/r.width*100).toFixed(1)+'%');
    el.style.setProperty('--my',((e.clientY-r.top)/r.height*100).toFixed(1)+'%');
  },{passive:true});
  el.addEventListener('pointerleave',function(){el.style.removeProperty('--mx');el.style.removeProperty('--my');});
});
```

## 6. Untergründe

```css
.wall{position:fixed;inset:0;height:100vh;height:100lvh;z-index:-1}
[data-bg="farbig"] .wall{background:
  radial-gradient(circle 19vmin at 88% 9%,#3d6f93 99%,transparent),
  radial-gradient(circle 7vmin at 44% 55%,#6d4d86 99%,transparent),
  radial-gradient(circle 30vmin at 94% 43%,#8a5a4a 99%,transparent),
  radial-gradient(circle 26vmin at 20% 74%,#84496a 99%,transparent),
  radial-gradient(circle 12vmin at 70% 88%,#55508f 99%,transparent),
  linear-gradient(165deg,#1c2247,#2f2a5e 40%,#55305f 72%,#6e3d48)}
[data-bg="hell"] .wall{background:
  radial-gradient(circle 19vmin at 88% 9%,#d3e0f2 99%,transparent),
  radial-gradient(circle 7vmin at 44% 55%,#e0daf0 99%,transparent),
  radial-gradient(circle 30vmin at 94% 43%,#f0dfd0 99%,transparent),
  radial-gradient(circle 26vmin at 20% 74%,#eed8e1 99%,transparent),
  radial-gradient(circle 12vmin at 70% 88%,#d5e8df 99%,transparent),
  linear-gradient(165deg,#eef0f5,#f0eef4 50%,#f4efec)}
[data-bg="dunkel"] .wall{background:
  radial-gradient(circle 19vmin at 88% 9%,#18264f 99%,transparent),
  radial-gradient(circle 7vmin at 44% 55%,#3f1f3a 99%,transparent),
  radial-gradient(circle 30vmin at 94% 43%,#2b1c47 99%,transparent),
  radial-gradient(circle 26vmin at 20% 74%,#0f3a33 99%,transparent),
  radial-gradient(circle 12vmin at 70% 88%,#45221a 99%,transparent),
  linear-gradient(165deg,#0a0b12,#000 62%)}
```

Regeln:

- Der Untergrund steht fest (`position:fixed`), der Inhalt gleitet darüber. Nicht `background-attachment:fixed` benutzen, das ruckelt auf dem iPhone.
- Er braucht **Formen mit Kanten** (hier Kreise). Auf einer einfarbigen Fläche sieht man kein Glas.
- Oben links bleibt der Untergrund ruhig: dort steht die große Überschrift frei. Keine Form hinter freistehendem Text.
- Ein Werkzeug darf die Kreise in Farbe, Größe und Lage ändern, solange der Typ bleibt: `hell` sehr hell mit blassen Pastelltönen, `dunkel` fast schwarz mit tiefen, gedeckten Farben, `farbig` dunkel und gedeckt (Blau-Violett bis Weinrot). Keine grellen oder leuchtenden Farben im Untergrund. Keine Fotos, bevor wir das getestet haben.

## 7. Schrift und Größen

Eine Schriftfamilie: die Systemschrift (`--font`). Auf dem iPhone ist das Apples eigene Schrift, am PC Segoe UI.

| Rolle | Größe / Zeilenhöhe | Stärke | Laufweite |
|---|---|---|---|
| Seitentitel | `clamp(46px,9vw,96px)` / 0.98 | 800 | -0.045em |
| Frage, große Aussage | 25px / 1.16 | 700 | -0.03em |
| Kartentitel | 22px / 1.2 | 700 | -0.025em |
| Kachelname | 20px | 700 | -0.025em |
| Fließtext, Knöpfe, Eingaben | 17px / 1.3 | 400, Knöpfe 600, Zeilentitel 590 | -0.01em |
| Nebentext | 15px | 400 | -0.01em |
| Kleintext | 13–14px | 400 | 0 |

- Eingabefelder nie kleiner als 16px, sonst zoomt das iPhone beim Antippen hinein.
- Zahlen in Listen und Tabellen: `font-variant-numeric:tabular-nums`.
- Keine Großbuchstaben-Beschriftungen, kein Sperren, keine zweite Schrift.
- Texte kurz, in normaler Schreibweise. Knöpfe sagen, was passiert („Antwort prüfen“, nicht „OK“).

## 8. Abstände und Rundungen

- Abstandsraster: 4, 8, 12, 16, 20, 24, 32 px.
- Seitenrand: 16px am Handy, 32px ab 760px Breite. Inhalt höchstens 1080px breit.
- Abstand zwischen Glasflächen: 12–14px am Handy, 16px am PC.
- Innenabstand: Kachel 16px (PC 22px), Karte 20px (PC 26px).
- Rundungen: Karte 32px, Kachel 30px, Zeile/Antwort 20px, Symbol-Plättchen 18px (klein 11px), alles Bedienbare als Kapsel (`999px`).
- Teile innerhalb einer Karte bekommen 20px oder die Kapselform, nie die große Kartenrundung.
- Antippbare Flächen mindestens 44px hoch, Knöpfe 52px, Zeilen 58–62px.
- Einziger Umbruchpunkt: `@media (min-width:760px)`.

Seite und schwebender Zurück-Knopf:

```css
.page{max-width:1080px;margin:0 auto;padding:96px 16px 64px}
.hero{padding:10px 6px 24px}
.hero h1{font-size:clamp(46px,9vw,96px);line-height:.98;font-weight:800;letter-spacing:-.045em;text-shadow:var(--text-shadow)}
.hero p{margin-top:12px;font-size:19px;color:var(--text-2);max-width:30em;text-shadow:var(--text-shadow)}

/* Schwebende Leiste oben: Zurück-Knopf, im Muster daneben der Umschalter */
.topbar{position:fixed;top:14px;left:0;right:0;z-index:30;pointer-events:none}
.topbar > div{max-width:1080px;margin:0 auto;padding:0 16px;display:flex;gap:10px;justify-content:space-between}
.back{pointer-events:auto;width:48px;height:48px;border-radius:50%;display:grid;place-items:center;flex:none;
  transition:transform .45s var(--spring)}
.back:active{transform:scale(.88)}
.back svg{width:11px;height:19px;margin-right:2px}
```

Auf den echten Seiten zusätzlich: `.topbar{top:calc(14px + env(safe-area-inset-top,0px))}` und `.page` unten `padding-bottom:calc(64px + env(safe-area-inset-bottom,0px))`.

Breiter Bildschirm (alle Bausteine zusammen):

```css
@media (min-width:760px){
  .page{padding:116px 32px 96px}
  .topbar > div{padding:0 32px}
  .tiles{grid-template-columns:repeat(4,1fr);gap:16px}
  .tile{min-height:204px;padding:22px}
  .cols{grid-template-columns:1.1fr 1fr;gap:16px;margin-top:16px}
  .card{padding:26px}
  .card.list,.note{margin-top:16px}
  .card.list{padding:6px 0}
  .list h2{padding:18px 26px 8px}.item{padding:0 26px}.item + .item::before{left:72px}
  .lower{display:grid;grid-template-columns:1.1fr 1fr;gap:16px;align-items:start}
}
@media (prefers-reduced-motion:reduce){*{transition-duration:.01s!important;animation:none!important}}
```

## 9. Bausteine

### Kachel (Startseite) und Symbol-Plättchen

Die Kachel ist Glas, getönt in der Kennfarbe des Werkzeugs. Die Farbklasse steht an der Kachel **und** am Plättchen. `--k` ist die Reihenfolge (0, 1, 2 …) für das Aufploppen beim Laden.

```html
<a class="tile glass c-qz" style="--k:2" href="/quiz/">
  <div class="ico c-qz"><svg viewBox="0 0 28 28">…</svg></div>
  <b>Quiz</b><span>Zehn Fragen pro Runde</span>
</a>
```

```css
.tiles{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tile{
  display:flex;flex-direction:column;gap:4px;min-height:164px;padding:16px;border-radius:var(--r-tile);
  color:inherit;text-decoration:none;
  background:linear-gradient(150deg,rgba(var(--c),var(--ta)),rgba(var(--c),var(--tb)) 70%),var(--glass-fill);
  transition:transform .45s var(--spring);
  animation:pop .7s var(--spring) backwards;animation-delay:calc(var(--k)*70ms + 80ms);
}
.tile:active{transform:scale(.95)}
.tile .ico{margin-bottom:auto}
.tile b{font-size:20px;font-weight:700;letter-spacing:-.025em;margin-top:14px}
.tile span{font-size:14px;color:var(--text-2)}
@media (hover:hover){.tile:hover{transform:translateY(-4px) scale(1.015)}.tile:hover:active{transform:scale(.95)}}
@keyframes pop{from{opacity:0;transform:translateY(22px) scale(.9)}}

.c-bg{--c:232,138,64;--c1:#f2a850;--c2:#dd6a2c}
.c-we{--c:70,150,225;--c1:#6cbcf0;--c2:#2f7fd6}
.c-qz{--c:140,110,225;--c1:#a890ee;--c2:#6f50d4}
.c-dp{--c:70,175,115;--c1:#6ccb8e;--c2:#2f9a5c}

.ico{
  width:56px;height:56px;border-radius:18px;display:grid;place-items:center;color:#fff;flex:none;
  background:linear-gradient(180deg,rgba(255,255,255,.16),rgba(255,255,255,0) 52%),linear-gradient(160deg,var(--c1),var(--c2));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,0,0,.12),0 6px 12px -8px var(--c2),0 2px 4px rgba(0,0,0,.12);
}
.ico svg{width:30px;height:30px;filter:drop-shadow(0 1px 1px rgba(0,0,0,.25))}
.ico.s{width:34px;height:34px;border-radius:11px;box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,0,0,.12),0 3px 6px -4px var(--c2)}
.ico.s svg{width:20px;height:20px}
```

Kennfarben: Backgammon orange (`c-bg`), Wetter blau (`c-we`), Quiz violett (`c-qz`), Depot grün (`c-dp`). `--c` ist dieselbe Farbe als drei Zahlen für die Tönung. Symbole: eigene Zeichnung, weiß, einfache Formen, Raster 28×28. Die Zeichnungen stehen in der Vorlage.

Das Aufploppen der Kacheln ist die einzige Bewegung, die von selbst läuft. Sonst bewegt sich nur etwas, wenn man es antippt.

### Karte

```html
<section class="card glass"><h2>Neue Runde</h2><p class="sub">…</p> … </section>
```
```css
.cols{display:grid;gap:14px;margin-top:14px}
.card{border-radius:var(--r-card);padding:20px}
.card h2{font-size:22px;line-height:1.2;font-weight:700;letter-spacing:-.025em}
.card .sub{font-size:15px;color:var(--text-2);margin-top:2px}
.stack{display:grid;gap:14px;align-content:start}
```

### Fortschritt und Antwortzeile (Quiz)

```html
<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="10" aria-valuenow="4"><i style="width:40%"></i></div>
<div class="answers" role="radiogroup">
  <button class="answer" role="radio" aria-checked="true"><span class="k">B</span>Saturn</button>
</div>
```
```css
/* Fortschritt */
.progress{height:10px;border-radius:99px;background:var(--well);box-shadow:var(--well-shadow);margin:12px 0 18px;overflow:hidden}
.progress i{display:block;height:100%;width:40%;border-radius:99px;
  background:linear-gradient(180deg,rgba(255,255,255,.18),rgba(255,255,255,0) 55%),linear-gradient(180deg,var(--accent-hi),var(--accent));transition:width .6s var(--spring)}
.qhead{display:flex;justify-content:space-between;font-size:15px;color:var(--text-2)}
.question{font-size:25px;line-height:1.16;font-weight:700;letter-spacing:-.03em;margin-bottom:16px}

/* Antworten */
.answers{display:grid;gap:10px}
.answer{
  display:flex;align-items:center;gap:12px;width:100%;min-height:58px;padding:9px 16px 9px 9px;text-align:left;
  border-radius:var(--r-row);background:var(--raised);box-shadow:var(--raised-shadow);
  font-weight:590;transition:transform .45s var(--spring),background .2s,box-shadow .2s;
}
.answer:active{transform:scale(.97)}
.answer .k{width:40px;height:40px;border-radius:13px;display:grid;place-items:center;flex:none;font-size:15px;font-weight:700;
  background:var(--well);box-shadow:var(--well-shadow)}
.answer[aria-checked="true"]{
  color:#fff;text-shadow:0 1px 1px rgba(0,40,120,.4);
  background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,0) 52%),linear-gradient(180deg,var(--accent-hi),var(--accent));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,30,110,.2),0 8px 18px -10px var(--accent);
}
.answer[aria-checked="true"] .k{background:rgba(255,255,255,.28);box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}
.verdict{min-height:22px;margin-top:12px;font-size:15px;font-weight:590}
```

Für „richtig“ und „falsch“ dieselbe Zeile mit dem grünen bzw. roten Verlauf statt Blau, dazu immer ein Wort („Richtig“, „Nicht ganz“).

### Knopf (Haupt- und Nebenknopf)

Pro Karte höchstens ein Hauptknopf. Er steht rechts, der Nebenknopf links.

```html
<div class="btns"><button class="btn side">Abbrechen</button><button class="btn main">Runde starten</button></div>
```
```css
.btns{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}
.btn{
  min-height:52px;padding:0 14px;border-radius:var(--r-pill);font-weight:600;flex:1 1 0;min-width:0;white-space:nowrap;
  transition:transform .45s var(--spring),filter .2s;
}
.btn:active{transform:scale(.94);filter:brightness(.94)}
.btn.main{
  color:#fff;text-shadow:0 1px 1px rgba(0,40,120,.4);
  background:linear-gradient(180deg,rgba(255,255,255,.14),rgba(255,255,255,0) 52%),linear-gradient(180deg,var(--accent-hi),var(--accent));
  box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,30,110,.2),0 8px 18px -10px var(--accent),0 2px 4px rgba(0,0,0,.12);
}
.btn.side{background:var(--raised);box-shadow:var(--raised-shadow)}
```

### Auswahl-Leiste

```html
<div class="seg" style="--n:3;--i:1" role="radiogroup" aria-label="Schwierigkeit">
  <label><input type="radio" name="lvl">Leicht</label>
  <label><input type="radio" name="lvl" checked>Mittel</label>
  <label><input type="radio" name="lvl">Schwer</label>
</div>
```
`--n` ist die Anzahl, `--i` die gewählte Stelle (ab 0). Ein kleines Skript setzt `--i` beim Wechsel:

```js
document.querySelectorAll('.seg').forEach(function(seg){
  [].slice.call(seg.querySelectorAll('input')).forEach(function(inp,i){
    function use(){seg.style.setProperty('--i',i);}
    inp.addEventListener('change',use);
    if(inp.checked){use();}
  });
});
```
```css
.seg{position:relative;display:grid;grid-template-columns:repeat(var(--n),1fr);padding:3px;border-radius:var(--r-pill);
  background:var(--well);box-shadow:var(--well-shadow)}
.seg::before{
  content:"";position:absolute;top:3px;bottom:3px;left:3px;width:calc((100% - 6px)/var(--n));border-radius:var(--r-pill);
  transform:translateX(calc(var(--i)*100%));transition:transform .45s var(--spring);
  background:var(--thumb);
  box-shadow:inset 0 1px 0 rgba(255,255,255,.4),inset 0 0 0 .5px rgba(255,255,255,.18),0 4px 12px rgba(0,0,0,.2),0 1px 2px rgba(0,0,0,.14);
}
.seg label{position:relative;display:grid;place-items:center;min-height:40px;font-size:15px;font-weight:590;cursor:pointer;border-radius:var(--r-pill)}
.seg input{position:absolute;opacity:0;inset:0;width:100%;height:100%;margin:0;cursor:pointer}
.seg label:has(input:focus-visible){outline:3px solid var(--accent-hi);outline-offset:1px}
```
Höchstens vier Punkte, jeweils ein kurzes Wort.

### Schalter

```html
<div class="rowline"><label for="sw-time">Zeitlimit<small>20 Sekunden pro Frage</small></label>
  <input class="switch" type="checkbox" role="switch" id="sw-time" checked></div>
```
```css
.rowline{display:flex;align-items:center;justify-content:space-between;gap:14px;min-height:50px}
.rowline + .rowline{border-top:.5px solid var(--hair)}
.rowline small{display:block;font-size:13px;color:var(--text-2);font-weight:400}
.rowline label{font-weight:500}
.switch{
  -webkit-appearance:none;appearance:none;flex:none;margin:0;width:62px;height:34px;border-radius:99px;position:relative;cursor:pointer;
  background:var(--well);box-shadow:var(--well-shadow);transition:background .25s,box-shadow .25s;
}
.switch::after{
  content:"";position:absolute;top:3px;left:3px;width:38px;height:28px;border-radius:99px;
  background:linear-gradient(180deg,#fff,#e9e9ef);
  box-shadow:inset 0 1px 0 #fff,inset 0 -2px 3px rgba(0,0,0,.08),0 4px 10px rgba(0,0,0,.28),0 1px 2px rgba(0,0,0,.2);
  transition:transform .4s var(--spring);
}
.switch:checked{background:linear-gradient(180deg,#2fae52,#45c768);box-shadow:inset 0 2px 5px rgba(0,60,20,.35)}
.switch:checked::after{transform:translateX(18px)}
.switch:disabled{opacity:.45;cursor:default}
```

### Eingabefeld

```html
<div class="field"><label for="player">Spielername</label><input id="player" type="text" placeholder="z. B. Würfelkönig"></div>
```
```css
.field{display:grid;gap:6px}
.field label{font-size:15px;font-weight:590}
.field input{
  width:100%;height:52px;padding:0 20px;border:0;border-radius:var(--r-pill);
  background:var(--well);box-shadow:var(--well-shadow);outline-offset:1px;
}
.field input::placeholder{color:var(--text-2);opacity:1}
```

Die Beschriftung steht immer sichtbar über dem Feld, nie nur als Platzhalter.

### Liste

Eine Glaskarte, darin Zeilen mit Haarlinie. Die Linie beginnt erst hinter dem Symbol.

```html
<section class="card glass list"><h2>Zuletzt gespielt</h2>
  <button class="item"><div class="ico s c-qz">…</div>
    <div class="t"><b>Quiz</b><span>Allgemeinwissen, mittel</span></div>
    <span class="v">8 von 10</span>
    <svg class="chev" viewBox="0 0 8 14" fill="none"><path d="m1 1 6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
  </button>
</section>
```
```css
.card.list{margin-top:14px;padding:6px 0}
.list h2{padding:14px 20px 8px}
.item{display:flex;align-items:center;gap:12px;padding:0 20px;min-height:62px;width:100%;text-align:left;position:relative}
.item + .item::before{content:"";position:absolute;top:0;left:66px;right:0;border-top:.5px solid var(--hair)}
.item:active{background:var(--raised)}
.item .t{flex:1;min-width:0}
.item .t b{display:block;font-weight:590}
.item .t span{display:block;font-size:14px;color:var(--text-2)}
.item .v{font-size:15px;color:var(--text-2);font-variant-numeric:tabular-nums;white-space:nowrap}
.item .chev{width:8px;height:14px;opacity:.5;flex:none}
```
Der Pfeil rechts nur, wenn die Zeile irgendwohin führt.

## 10. Regeln für Lesbarkeit

1. Text steht auf Glas oder oben links auf dem ruhigen Teil des Untergrunds, sonst nirgends.
2. Die Textfarbe kommt immer aus `--text` oder `--text-2`. Keine eigenen Grautöne.
3. Nebentext (`--text-2`) nie kleiner als 13px und nie für etwas, das man lesen **muss**.
4. Auf Blau, Grün und Rot steht immer weißer Text in mindestens 600er Stärke.
5. Blau als Textfarbe nur über `--accent-text`.
6. Bedeutung nie nur über Farbe: „gewählt“ hat zusätzlich die volle Fläche, „richtig/falsch“ zusätzlich ein Wort.
7. Wer das Glas klarer macht (kleinere Deckkraft in `--glass-fill`, kleineres `--blur`), muss danach auf allen drei Untergründen neu prüfen, besonders kleinen Text über dem orangen und dem hellblauen Kreis.
8. Jedes Bedienteil ist per Tastatur erreichbar und zeigt den blauen Fokusring.
9. Depot-Zahlen und Kurven: immer auf einer Glaskarte, Zahlen in `--text`, nie direkt auf dem Untergrund.

## 11. Was auf dem iPhone zu beachten ist

- Immer beide Schreibweisen: `-webkit-backdrop-filter` **und** `backdrop-filter`.
- `viewport-fit=cover` setzen und den Zurück-Knopf mit `env(safe-area-inset-top)` vom Rand weghalten (Notch), unten `env(safe-area-inset-bottom)`.
- Untergrund als eigenes `position:fixed`-Element, Höhe `100lvh`, weil die Adressleiste von Safari ein- und ausfährt.
- Eingaben mindestens 16px Schrift, sonst zoomt Safari.
- `:hover` nur innerhalb von `@media (hover:hover)`, sonst bleibt der Effekt nach dem Antippen kleben. Rückmeldung beim Antippen über `:active` (Verkleinern mit Federn).
- Keine Animation auf `backdrop-filter` oder auf der Größe einer Glasfläche. Bewegt wird nur per `transform` und `opacity`.
- Wenn es auf einem älteren iPhone ruckelt: zuerst `--blur` senken und `brightness(...)` aus dem Glas-Rezept streichen, dann die Zahl der Glasflächen verringern.
- Die Linsen-Verzerrung am Glasrand kann iPhone Safari nicht. Sie ist in der Vorlage nur eine abschaltbare Zugabe für Chrome und Edge am PC (Schalter „Linsenrand“) und gehört **nicht** in die echten Seiten, solange Koni das nicht ausdrücklich will.

## 12. Offene Punkte

- Welche Werkzeuge außer dem Quiz später bunt werden.
- Eigene Untergrund-Farben je Werkzeug (z. B. Wetter je nach Wetterlage)?
- Am echten iPhone hat bisher nur Koni geschaut (Runde 1). Danach: erst mutiger gewünscht, dann Farben und Glanz als zu grell und zu stark zurückgewiesen. Runde 4 ist von ihm noch nicht bestätigt.

## 13. Prüfstand

Geprüft (im eingebauten Browser der Claude-App, Chrome-Technik): 375px und 1280px Breite, Hell, Dunkel und Bunt, Antippen von Antworten, Auswahl-Leiste und Schaltern, Linsen-Zugabe (in Runde 1).

Nicht geprüft: die automatische Umschaltung auf Dunkel anhand der Geräte-Einstellung (der Prüf-Browser meldet immer „hell“), Safari auf dem iPhone durch Claude, Firefox, Handys unter 360px, Tastatur- und Vorlese-Bedienung im Detail, gemessene Kontrastwerte, Flüssigkeit auf älteren iPhones.
