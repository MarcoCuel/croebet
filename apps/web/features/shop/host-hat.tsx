import Image from "next/image";

export function HostHat({
  imageUrl,
  decorative = false,
}: {
  imageUrl?: string;
  decorative?: boolean;
}) {
  return (
    <span
      className="pointer-events-none absolute -top-4 -left-4"
      title={decorative ? undefined : "Host"}
    >
      <Image
        src={imageUrl ?? "/host.svg"}
        width={40}
        height={40}
        unoptimized
        alt={decorative ? "" : "Host"}
        className="size-10 object-contain"
      />
    </span>
  );
}