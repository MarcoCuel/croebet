import Image from "next/image";

export function HostHat({ imageUrl, decorative = false }: { imageUrl?: string; decorative?: boolean }) {
  return (
    <span className="pointer-events-none absolute -top-2 -left-1" title={decorative ? undefined : "Host"}>
      <Image
        src={imageUrl ?? "/host.svg"}
        width={21}
        height={20}
        unoptimized
        alt={decorative ? "" : "Host"}
        className={imageUrl ? "h-5 w-7 object-contain object-left-bottom" : "h-5 w-auto"}
      />
    </span>
  );
}
