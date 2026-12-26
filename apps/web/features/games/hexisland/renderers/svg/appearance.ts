// Medidas em unidades do viewBox, exceto a espessura fixa da grade em pixels CSS.
export const board2D = {
  font: "ui-sans-serif, system-ui, sans-serif",
  hexRadius: 60,
  margin: 63,

  grid: {
    color: "#F4DFA6",
    width: 6,
    cornerRadius: 8,
  },

  depth: {
    offsetY: 8,
    color: "#B59B63",
    shadowOffsetY: 20,
    shadowColor: "rgba(0, 0, 0, 0.12)",
  },

  token: {
    radius: 18,
    edgeWidth: 1.2,
    inset: {
      offsetY: -2,
      blur: 2,
      color: "#fff",
      opacity: 0.65,
    },
    textY: -1.8,
    textSize: 18,
    pipY: 12,
    pipGap: 3.6,
    pipRadius: 1.35,
  },

  port: {
    offset: 64,
    radius: 20,
    edgeWidth: 0,
    lineWidth: 12,
    fill: "#f7f1df",
    edge: "#5b6b85",
    line: "#7a4f27",
    text: "#3a342a",
    iconSize: 20,
    iconY: -16,
    ratioY: 12,
    ratioSize: 12,
    genericRatioSize: 14,
  },

  road: {
    endInset: 6,
    outerWidth: 10,
    innerWidth: 7,
  },

  building: {
    offsetY: -6,
    scale: 1.5,
  },

  robber: {
    offsetY: -6,
    scale: 1.8,
  },

  target: {
    hexInset: 4,
    roadWidth: 8.4,
    roadHitWidth: 18,
    settlementRadius: 10.2,
    cityRadius: 16.2,
  },
};