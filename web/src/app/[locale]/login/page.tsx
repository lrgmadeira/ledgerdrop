"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

export default function Login() {
  const { locale } = useParams<{ locale: string }>();
  const [token, setToken] = useState("");
  useEffect(() => {
    const value = location.hash.slice(1);
    if (value) {
      setToken(value);
      history.replaceState(null, "", location.pathname);
    }
  }, []);
  return (
    <main className="shell dashboard">
      <h1>LedgerDrop</h1>
      <form action="/api/auth" method="post">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="locale" value={locale} />
        <button className="button dark-button" disabled={!token}>
          {locale === "pt" ? "Confirmar início de sessão" : "Confirm sign-in"}
        </button>
      </form>
    </main>
  );
}
