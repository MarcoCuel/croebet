export function imageDeck(count = 84) {
  return {
    version: 1,
    cards: Array.from({ length: count }, (_, index) => ({
      mediaId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
      alt: `Ilustração ${index}`,
    })),
  };
}
