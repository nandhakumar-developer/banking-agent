import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

interface ButtonWithIconProps {
  label?: string;
  href?: string;
}

export default function ButtonWithIcon({
  label = "Let's Collaborate",
  href,
}: ButtonWithIconProps) {
  const className = "get-started group relative inline-flex h-11 w-fit cursor-pointer items-center justify-center overflow-hidden whitespace-nowrap rounded-full py-1 ps-5 pe-12 motion-safe:transition-all motion-safe:duration-500 hover:ps-12 hover:pe-5 focus-visible:ps-12 focus-visible:pe-5";
  const content = (
    <>
      <span>{label}</span>
      <span
        className="absolute right-1 grid size-9 place-items-center rounded-full bg-white text-[color:var(--brand-blue)] motion-safe:transition-all motion-safe:duration-500 group-hover:right-[calc(100%-40px)] group-hover:rotate-45 group-focus-visible:right-[calc(100%-40px)] group-focus-visible:rotate-45"
        aria-hidden="true"
      >
        <ArrowUpRight size={16} />
      </span>
    </>
  );

  return href ? (
    <Link href={href} scroll={false} className={className}>
      {content}
    </Link>
  ) : (
    <button type="button" className={className}>
      {content}
    </button>
  );
}
