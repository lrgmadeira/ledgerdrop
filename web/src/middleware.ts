import { NextRequest, NextResponse } from "next/server";
import { defaultLocale, isLocale, locales } from "@/lib/locales";

export function middleware(request: NextRequest): NextResponse {
  const first = request.nextUrl.pathname.split("/")[1] ?? "";
  if (isLocale(first)) return NextResponse.next();
  const languages = request.headers.get("accept-language") ?? "";
  const preference = languages
    .split(",")
    .map((part) => ({
      code: part.split(";")[0]?.trim().toLowerCase().split("-")[0] ?? "",
      q: Number(part.match(/q=([0-9.]+)/)?.[1] ?? 1),
    }))
    .sort((a, b) => b.q - a.q)
    .find((item) => locales.some((locale) => locale === item.code));
  const locale =
    locales.find((item) => item === preference?.code) ?? defaultLocale;
  const url = request.nextUrl.clone();
  url.pathname = `/${locale}${url.pathname === "/" ? "" : url.pathname}`;
  const response = NextResponse.redirect(url, 307);
  response.headers.set("Vary", "Accept-Language");
  return response;
}
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};
