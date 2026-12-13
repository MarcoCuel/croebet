import Image from "next/image";

export function CroinIcon({ size = 16 }: { size?: number }) {
  return (
    <Image
      src="/croin.png"
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      unoptimized
      className="inline-block shrink-0"
    />
  );
}
