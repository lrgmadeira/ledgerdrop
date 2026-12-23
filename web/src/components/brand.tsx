import Link from "next/link";
import type { Locale } from "@/lib/locales";

export function Brand({ locale }: { locale: Locale }) {
  return (
    <Link className="brand" href={`/${locale}`}>
      <span className="brand-mark" aria-hidden="true" />
      BancaGrid
    </Link>
  );
}
