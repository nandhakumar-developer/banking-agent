import Link from "next/link";
import { Headphones } from "lucide-react";
import { BrandMark } from "./brand-mark";

export function Header() {
  return (
    <header className="site-header">
      <nav className="site-header-inner" aria-label="Main navigation">
        <Link href="/" className="header-brand" aria-label="TMB home">
          <BrandMark />
        </Link>
        <p className="header-name">
          <span className="header-name-icon" aria-hidden="true">
            <Headphones size={15} strokeWidth={2.2} />
          </span>
          <span>AI Banking Assistant</span>
        </p>
      </nav>
    </header>
  );
}
