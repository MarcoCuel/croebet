import type { TableArtwork } from "@/three/table/artwork";

const back = { src: "/games/love-letter/card.webp" };
const face = (value: number) => ({ src: `/games/love-letter/${value}.webp` });

export const loveArtwork: Record<"classic" | "modern", TableArtwork> = {
  modern: { back, faces: Object.fromEntries(Array.from({ length: 10 }, (_, value) => [value, face(value)])) },
  classic: { back, faces: Object.fromEntries([1,2,3,4,5,7,8,9].map(value => [value, face(value)])) },
};
