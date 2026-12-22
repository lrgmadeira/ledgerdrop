import { JobPreview } from "@/components/preview";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/locales";
import { cookies } from "next/headers";
import { createHash } from "node:crypto";
import { and, eq, gt, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  conversionJobs,
  creditLedger,
  creditWallets,
  guestSessions,
} from "@/db/schema";
import { messages } from "@/lib/messages";
export const dynamic = "force-dynamic";
export default async function Dashboard({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<React.ReactElement> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = messages(locale);
  const token = (await cookies()).get("ld_guest")?.value;
  const tokenHash = token
    ? createHash("sha256").update(token).digest("hex")
    : "";
  const [session] = token
    ? await db
        .select({ id: guestSessions.id })
        .from(guestSessions)
        .where(
          and(
            eq(guestSessions.tokenHash, tokenHash),
            gt(guestSessions.expiresAt, new Date()),
          ),
        )
        .limit(1)
    : [];
  const [wallet] = session
    ? await db
        .select({ id: creditWallets.id, balance: creditWallets.balance })
        .from(creditWallets)
        .where(eq(creditWallets.guestSessionId, session.id))
        .limit(1)
    : [];
  const jobs = session
    ? await db
        .select({
          id: conversionJobs.id,
          status: conversionJobs.status,
          sourceName: conversionJobs.sourceName,
          resultStorageKey: conversionJobs.resultStorageKey,
          createdAt: conversionJobs.createdAt,
        })
        .from(conversionJobs)
        .where(eq(conversionJobs.guestSessionId, session.id))
        .orderBy(desc(conversionJobs.createdAt))
        .limit(20)
    : [];
  const ledger = wallet
    ? await db
        .select({
          id: creditLedger.id,
          kind: creditLedger.kind,
          amount: creditLedger.amount,
          createdAt: creditLedger.createdAt,
        })
        .from(creditLedger)
        .where(eq(creditLedger.walletId, wallet.id))
        .orderBy(desc(creditLedger.createdAt))
        .limit(10)
    : [];
  return (
    <main>
      <header className="topbar shell">
        <Link className="brand" href={`/${locale}`}>
          <span className="brand-mark">L</span> ledgerdrop
        </Link>
        <Link href={`/${locale}`}>← {t.convertAnother}</Link>
      </header>
      <section className="dashboard shell">
        <span className="eyebrow dark">
          <i />
          YOUR WORKSPACE
        </span>
        <h1>{t.dashboardTitle}</h1>
        <p>{t.workspace}</p>
        <div className="dashboard-panel">
          <span className="dashboard-icon">◈</span>
          <h2>
            {wallet
              ? `${new Intl.NumberFormat(locale).format(wallet.balance)} ${t.available}`
              : t.dashboardTitle}
          </h2>
          <p>{wallet ? t.perDocument : t.notice}</p>
          <a className="button dark-button" href={`/${locale}#pricing`}>
            {t.buyPack} <span>↗</span>
          </a>
        </div>
        <h2 className="dashboard-subheading">{t.recentJobs}</h2>
        {jobs.length ? (
          <div className="job-list">
            {jobs.map((job) => (
              <div className="job-row" key={job.id}>
                <span className="job-name">{job.sourceName}</span>
                <span className={`job-status status-${job.status}`}>
                  {job.status.replaceAll("_", " ")}
                  {job.status !== "failed" ? (
                    <JobPreview locale={locale} id={job.id} />
                  ) : null}
                </span>
                <time dateTime={job.createdAt.toISOString()}>
                  {job.createdAt.toLocaleDateString(locale)}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-state">{t.noJobs}</p>
        )}
        <h2 className="dashboard-subheading">{t.activity}</h2>
        {ledger.length ? (
          <div className="job-list">
            {ledger.map((entry) => (
              <div className="job-row" key={entry.id}>
                <span className="job-name">{entry.kind}</span>
                <span className="job-status">
                  {entry.amount > 0 ? "+" : ""}
                  {new Intl.NumberFormat(locale).format(entry.amount)}
                </span>
                <time dateTime={entry.createdAt.toISOString()}>
                  {entry.createdAt.toLocaleDateString(locale)}
                </time>
              </div>
            ))}
          </div>
        ) : (
          <p className="empty-state">{t.noActivity}</p>
        )}
      </section>
    </main>
  );
}
