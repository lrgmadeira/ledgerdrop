import { NextRequest, NextResponse } from "next/server";
import { defaultLocale, isLocale, locales } from "@/lib/locales";

export function middleware(request: NextRequest): NextResponse {
  const first = request.nextUrl.pathname.split("/")[1] ?? "";
  if (isLocale(first)) {
    if (
      process.env.PRICE_EXPERIMENT_ENABLED !== "true" ||
      /^[a-f0-9]{32}$/.test(request.cookies.get("ld_price")?.value ?? "")
    )
      return NextResponse.next();
    const seed = crypto.randomUUID().replaceAll("-", "");
    request.cookies.set("ld_price", seed);
    const response = NextResponse.next({
      request: { headers: request.headers },
    });
    response.cookies.set("ld_price", seed, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 86400,
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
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
    "/((?!api|_next/static|_next/image|favicon.ico|bancagrid.svg|robots.txt|sitemap.xml).*)",
  ],
};
