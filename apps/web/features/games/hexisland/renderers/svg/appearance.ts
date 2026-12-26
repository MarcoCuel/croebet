// Medidas em unidades do viewBox, exceto a espessura fixa da grade em pixels CSS.
export const board2D = {
  font: "ui-sans-serif, system-ui, sans-serif",
  hexRadius: 60,
  margin: 63,
  grid: { color: "#F4DFA6", width: 6, cornerRadius: 8 },
  token: {
    radius: 18,
    edgeWidth: 1.2,
    inset: { offsetY: -2, blur: 2, color: "#fff", opacity: 0.65 },
    textY: -1.8,
    textSize: 18,
    pipY: 12,
    pipGap: 3.6,
    pipRadius: 1.35,
  },
  port: {
    offset: 42, radius: 16.8, edgeWidth: 3, lineWidth: 3.2,
    fill: "#f7f1df", edge: "#5b6b85", line: "#7a4f27", text: "#3a342a",
    iconSize: 18, iconY: -15, ratioY: 12, ratioSize: 9, genericRatioSize: 14,
  },
  road: { endInset: 7.8, outerWidth: 10.8, innerWidth: 6 },
  building: { offsetY: -2, scale: 2.04 },
  robber: { offsetY: -6, scale: 1.8 },
  target: { hexInset: 4, roadWidth: 8.4, roadHitWidth: 18, settlementRadius: 10.2, cityRadius: 16.2 },
};
