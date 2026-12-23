import { rollout } from "@/lib/pilot";
import { LocalePicker } from "@/components/locale-picker";
import { Help } from "@/components/help";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import {
  creditLedger,
  creditWallets,
  users,
  checkouts,
  conversionJobs,
} from "@/db/schema";
import { currentGuest, scope } from "@/lib/session";
import { accountant } from "@/lib/wallet";
import { formats } from "@/lib/preview";
import { isLocale } from "@/lib/locales";
import { messages } from "@/lib/messages";
import { ApiKey, PaymentStatus } from "@/components/billing";
import { PlanPicker } from "@/components/plans";
import { UploadForm } from "@/components/upload-form";
import { JobPreview } from "@/components/preview";

export const dynamic = "force-dynamic";
export default async function Dashboard({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    checkout?: string;
    paid?: string;
    login?: string;
    page?: string;
  }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const query = await searchParams;
  const pt = locale === "pt";
  const t = messages(locale);
  const session = await currentGuest();
  const uid = session?.userId;
  const [user] = uid
    ? await db.select().from(users).where(eq(users.id, uid))
    : [];
  const [wallet] = session
    ? await db
        .select()
        .from(creditWallets)
        .where(
          uid
            ? eq(creditWallets.userId, uid)
            : eq(creditWallets.guestSessionId, session.id),
        )
    : [];
  const page = Math.min(
    10000,
    Math.max(1, parseInt(query.page ?? "1", 10) || 1),
  );
  const entries = wallet
    ? await db
        .select()
        .from(creditLedger)
        .where(eq(creditLedger.walletId, wallet.id))
        .orderBy(desc(creditLedger.createdAt), desc(creditLedger.id))
        .offset((page - 1) * 20)
        .limit(21)
    : [];
  const customers = uid
    ? await db
        .selectDistinct({ id: checkouts.customerId })
        .from(checkouts)
        .where(and(eq(checkouts.userId, uid), isNotNull(checkouts.paidAt)))
    : [];
  const pro = uid && (await accountant(uid));
  const [paid] =
    session && typeof query.paid === "string"
      ? await db
          .select()
          .from(checkouts)
          .where(
            and(
              eq(checkouts.id, query.paid),
              eq(checkouts.guestId, session.id),
              isNotNull(checkouts.paidAt),
            ),
          )
      : [];
  const jobs = session
    ? await db
        .select({
          id: conversionJobs.id,
          status: conversionJobs.status,
          unlocked: conversionJobs.unlockedAt,
        })
        .from(conversionJobs)
        .where(scope(session))
        .orderBy(desc(conversionJobs.createdAt))
        .limit(20)
    : [];
  if (paid?.jobId && session && !jobs.some((j) => j.id === paid.jobId)) {
    const [extra] = await db
      .select({
        id: conversionJobs.id,
        status: conversionJobs.status,
        unlocked: conversionJobs.unlockedAt,
      })
      .from(conversionJobs)
      .where(and(scope(session), eq(conversionJobs.id, paid.jobId)));
    if (extra) jobs.unshift(extra);
  }
  const format = user?.defaultFormat ?? "xlsx";
  const hidden = <input type="hidden" name="locale" value={locale} />;
  return (
    <main>
      <header className="topbar">
        <Link className="brand" href={`/${locale}`}>
          <span className="brand-mark">L</span> ledgerdrop
        </Link>
        <nav>
          {user ? (
            <form action="/api/auth" method="post">
              {hidden}
              <button name="action" value="logout">
                {pt ? "Sair" : "Sign out"}
              </button>
            </form>
          ) : (
            <Link href={`/${locale}`}>{t.convertAnother}</Link>
          )}
          <LocalePicker
            languages={rollout().languages}
            locale={locale}
            label={t.locale}
          />
        </nav>
      </header>
      <section className="shell dashboard">
        <h1>{t.dashboardTitle}</h1>
        <Help
          locale={locale}
          status={{
            credits: wallet?.balance ?? 0,
            jobs: jobs.map((j) => j.id.slice(0, 8) + " · " + j.status),
          }}
        />
        {typeof query.checkout === "string" && (
          <PaymentStatus checkout={query.checkout} locale={locale} />
        )}
        {paid && (
          <p role="status">
            {pt ? "Pagamento recebido." : "Payment received."}{" "}
            {paid.jobId &&
              !jobs.some((j) => j.id === paid.jobId && j.unlocked) &&
              (pt
                ? "Ficheiro indisponível. Os créditos ficaram na conta."
                : "File unavailable. Credits remain in your account.")}
          </p>
        )}
        <div className="billing-grid">
          <div className="billing-card">
            {user || wallet?.balance ? (
              <h2>
                {(wallet?.balance ?? 0).toLocaleString(locale)} {t.available}
              </h2>
            ) : null}
            <p>{t.credit}</p>
            {user ? (
              <>
                <p>{user.email}</p>
                {customers.map(
                  ({ id }, index) =>
                    id && (
                      <form key={id} method="post" action="/api/billing">
                        {hidden}
                        <input type="hidden" name="customer" value={id} />
                        <button
                          className="button dark-button"
                          name="action"
                          value="portal"
                        >
                          {pt
                            ? "Gerir faturação e descarregar faturas com IVA"
                            : "Manage Billing & Download VAT Invoices"}{" "}
                          {customers.length > 1 ? index + 1 : ""} ↗
                        </button>
                      </form>
                    ),
                )}
                <form method="post" action="/api/billing">
                  {hidden}
                  <label>
                    {pt ? "Formato predefinido" : "Default export format"}{" "}
                    <select defaultValue={format} name="format">
                      {formats.map((f) => (
                        <option key={f} value={f}>
                          {
                            {
                              xlsx: "Excel",
                              csv: "CSV",
                              dot: "CSV (1.25)",
                              eu: "Generic EU Accounting",
                              datev: "DATEV",
                              xero: "Xero",
                              quickbooks: "QuickBooks",
                            }[f]
                          }
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="button dark-button"
                    name="action"
                    value="format"
                  >
                    {pt ? "Guardar" : "Save"}
                  </button>
                </form>
                {pro && <ApiKey locale={locale} />}
              </>
            ) : (
              <form method="post" action="/api/auth">
                {hidden}
                <h2>
                  {pt
                    ? "Aceder ao saldo e às faturas"
                    : "Access credits and invoices"}
                </h2>
                <input
                  aria-label="Email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  placeholder={
                    pt ? "Email usado no pagamento" : "Checkout email"
                  }
                  required
                />
                <button className="button dark-button">
                  {pt ? "Enviar ligação de acesso" : "Email me a sign-in link"}
                </button>
                {query.login === "sent" && (
                  <p role="status">
                    {pt
                      ? "Se a conta existir, receberá uma ligação válida por 15 minutos."
                      : "If the account exists, a link valid for 15 minutes is on its way."}
                  </p>
                )}
                {query.login === "expired" && (
                  <p>
                    {pt
                      ? "Ligação inválida ou expirada."
                      : "Invalid or expired link."}
                  </p>
                )}
              </form>
            )}
            <details>
              <summary>{t.checkout}</summary>
              <PlanPicker locale={locale} />
            </details>
          </div>
          <div className="billing-card">
            <h2>{t.step1}</h2>
            <UploadForm defaultFormat={format} labels={t} locale={locale} />
          </div>
        </div>
        <h2 className="dashboard-subheading">{t.recentJobs}</h2>
        {pro && jobs.some((j) => j.unlocked) && (
          <form action="/api/conversions/batch" method="post">
            <input type="hidden" name="format" value={format} />
            {jobs
              .filter((j) => j.unlocked)
              .slice(0, 20)
              .map((j) => (
                <input type="hidden" name="job" key={j.id} value={j.id} />
              ))}
            <button className="button dark-button">
              {pt ? "Descarregar desbloqueados" : "Download unlocked files"} ·
              ZIP
            </button>
          </form>
        )}
        {jobs.map((j) => (
          <article key={j.id} className="job-row" id={"job-" + j.id}>
            <strong>PDF · {j.id.slice(0, 8)}</strong>
            <JobPreview id={j.id} locale={locale} defaultFormat={format} />
          </article>
        ))}
        {!jobs.length && <p>{t.noJobs}</p>}
        <h2 className="dashboard-subheading">{t.activity}</h2>
        {entries.slice(0, 20).map((e) => (
          <div className="ledger-line" key={e.id}>
            <time>{e.createdAt.toLocaleString(locale)}</time>
            <span>
              {e.kind === "reservation" ? (pt ? "Páginas" : "Pages") : e.kind}
            </span>
            <b>
              {e.amount > 0 ? "+" : ""}
              {e.amount.toLocaleString(locale)}
            </b>
            <span>{e.balanceAfter.toLocaleString(locale)}</span>
          </div>
        ))}
        {!entries.length && <p>{t.noActivity}</p>}
        {page > 1 && (
          <Link href={`/${locale}/dashboard?page=${page - 1}`}>←</Link>
        )}{" "}
        {entries.length > 20 && (
          <Link href={`/${locale}/dashboard?page=${page + 1}`}>→</Link>
        )}
      </section>
    </main>
  );
}
