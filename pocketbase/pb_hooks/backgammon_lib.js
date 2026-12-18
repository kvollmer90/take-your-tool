// Prompt und Auswertung für die Fotoerkennung (aus der Artifact-Version übernommen).

function numbering(seat, col) {
  // Heimfeld aus Sicht des Fotografen: von Konis Platz liegt Weiß unten links, Schwarz oben links; von Mondels Platz um 180° gedreht.
  const home = { K: { W: "bottom-left", B: "top-left" }, M: { W: "top-right", B: "bottom-right" } }[seat][col];
  const vert = home.startsWith("bottom") ? "bottom" : "top", other = vert === "bottom" ? "top" : "bottom";
  const side = home.endsWith("left") ? "left" : "right", far = side === "left" ? "right" : "left";
  return `${col === "W" ? "WHITE" : "BLACK"}: home board is the ${home} quarter. Point 1 is the ${vert} ${side} corner, numbers rise towards the hinge, point 6 is next to the hinge. Points 7-12: ${vert} row of the ${far} half, from the hinge (7) to the ${vert} ${far} corner (12). Points 13-18: ${other} row of the ${far} half, from the ${other} ${far} corner (13) to the hinge (18). Points 19-24: ${other} row of the ${side} half, from the hinge (19) to the ${other} ${side} corner (24). On the hinge/bar: 25.`;
}

function prompt(seat) {
  return `This photo shows a finished backgammon game on a wooden board with a hinge in the middle. One colour has borne off all its checkers and won. The LOSER is the colour that still has checkers standing on the points (triangles).

Checkers lying in a loose heap or stack off the points (for example piled near the middle of the board, or next to the board) are borne off: ignore them completely.

Point numbering as seen in this photo:
- ${numbering(seat, "W")}
- ${numbering(seat, "B")}

Checkers on one point form a column from the board edge towards the middle; because of perspective the column can look slanted. Use the triangle each column starts on. Count stacked checkers carefully.

Known pitfall: the raised frame at the outer edge can hide the corner triangle. A column right next to the outer frame is often on point 2, not point 1. Check which triangle it actually starts on.

Determine the losing colour, then list every point that still holds checkers of the losing colour. In "note" write a short remark in German if something is unclear, else an empty string.`;
}

const SCHEMA = {
  type: "object",
  properties: {
    loser: { type: "string", enum: ["white", "black"] },
    points: {
      type: "array",
      items: {
        type: "object",
        properties: { point: { type: "integer" }, checkers: { type: "integer" } },
        required: ["point", "checkers"],
        additionalProperties: false,
      },
    },
    note: { type: "string" },
  },
  required: ["loser", "points", "note"],
  additionalProperties: false,
};

function request(imageB64, mediaType, seat) {
  return {
    model: "claude-opus-5-5",
    max_tokens: 16000,
    fallbacks: "default",
    output_config: { effort: "high", format: { type: "json_schema", schema: SCHEMA } },
    messages: [{
      role: "user",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: imageB64 } },
        { type: "text", text: prompt(seat) },
      ],
    }],
  };
}

// Antwort prüfen und Augen ausrechnen. Die Summe rechnet der Server, nicht das Modell.
function evaluate(r) {
  const loser = r.loser === "white" ? "K" : r.loser === "black" ? "M" : null;
  const points = (Array.isArray(r.points) ? r.points : [])
    .map((p) => ({ point: Number(p.point), checkers: Number(p.checkers) }))
    .filter((p) => p.checkers > 0 && p.checkers <= 15 && p.point >= 1 && p.point <= 25)
    .sort((a, b) => a.point - b.point);
  if (!loser || !points.length) throw new Error("unvollständig");
  const pips = points.reduce((a, p) => a + p.point * p.checkers, 0);
  const checkers = points.reduce((a, p) => a + p.checkers, 0);
  let note = String(r.note || "");
  if (checkers > 15) note = (note ? note + " " : "") + `Achtung: ${checkers} Steine gezählt, mehr als 15 ist unmöglich.`;
  return { loser, pips, points, note };
}

module.exports = { request, evaluate };
