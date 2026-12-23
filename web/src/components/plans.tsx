"use client";
import { createContext, useContext, type ReactNode } from "react";
import { codes, plans } from "@/lib/plans";
import { formatMoney, type Locale } from "@/lib/locales";

const Price = createContext<number>(plans.PACK_50.cents);
export function EntryPrice({
  cents,
  children,
}: {
  cents: number;
  children: ReactNode;
}) {
  return <Price.Provider value={cents}>{children}</Price.Provider>;
}
export function PlanPicker({
  locale,
  jobId = "",
  pages = 0,
}: {
  locale: Locale;
  jobId?: string;
  pages?: number;
}) {
  const entry = useContext(Price);
  const pt = locale === "pt";
  return (
    <form className="plans" action="/api/checkout" method="post">
      <input type="hidden" name="entry_quote" value={entry} />
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="conversion_job_id" value={jobId} />
      {codes.map((code) => {
        const plan = plans[code];
        return (
          <button
            key={code}
            disabled={pages > plan.credits}
            type="submit"
            name="plan_code"
            value={code}
          >
            <span>
              <strong>{plan.name}</strong>
              <small>
                {plan.credits.toLocaleString(locale)} {pt ? "páginas" : "pages"}
                {code === "ACCOUNTANT_MONTHLY" ? " · ZIP + API" : ""}
              </small>
            </span>
            <b>
              {formatMoney(
                code === "PACK_50" ? entry : plan.cents,
                "EUR",
                locale,
              )}
              {plan.monthly ? (pt ? "/mês" : "/mo") : ""} ↗
            </b>
          </button>
        );
      })}
      <small>
        {pt
          ? "1 crédito por página. IVA calculado no Checkout."
          : "One credit per page. Tax calculated at checkout."}
      </small>
    </form>
  );
}
