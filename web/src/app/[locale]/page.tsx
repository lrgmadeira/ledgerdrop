import { rollout } from "@/lib/pilot";
import { guidance } from "@/lib/guidance";
import { copy } from "@/lib/bank-copy";
import { PlanPicker } from "@/components/plans";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/locales";
import { messages } from "@/lib/messages";
import { UploadForm } from "@/components/upload-form";
import { LocalePicker } from "@/components/locale-picker";

const steps = ["01", "02", "03"];
export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<React.ReactElement> {
  const { locale: candidate } = await params;
  if (!isLocale(candidate)) notFound();
  const t = messages(candidate);
  return (
    <main>
      <header className="topbar">
        <Link className="brand" href={`/${candidate}`}>
          <span className="brand-mark">L</span> ledgerdrop
        </Link>
        <nav>
          <a href="#how">{t.how}</a>
          <a href="#pricing">{t.pricing}</a>
          <Link href={`/${candidate}/dashboard`}>{t.dashboard}</Link>
          <LocalePicker
            languages={rollout().languages}
            locale={candidate}
            label={t.locale}
          />
        </nav>
      </header>
      <section className="hero shell">
        <div className="hero-copy">
          <span className="eyebrow">
            <i />
            {t.eyebrow}
          </span>
          <h1>{t.title}</h1>
          <p className="intro">{t.intro}</p>
          <div className="hero-meta">
            <span className="check">✓</span> {t.step2}{" "}
            <span className="meta-divider">·</span> {t.safe}
          </div>
        </div>
        <div className="upload-card">
          <div className="card-kicker">
            <span className="file-icon">↥</span>
            <span>{guidance[candidate].converter}</span>
            <span className="secure-badge">{guidance[candidate].secure}</span>
          </div>
          <UploadForm
            locale={candidate}
            labels={{
              upload: t.upload,
              noUpload: t.noUpload,
              queued: t.queued,
              error: t.error,
            }}
          />
          <div className="card-footer">
            <svg
              className="lock-icon"
              aria-hidden="true"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="4" y="10" width="16" height="12" rx="3" />
              <path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2" />
            </svg>
            {t.notice}
          </div>
        </div>
        <div className="hero-index">
          <Link href={`/${candidate}/banks`}>
            {copy[candidate].directory} →
          </Link>
          <span>PDF → XLSX · CSV</span>
        </div>
      </section>
      <section className="how shell" id="how">
        <div className="section-heading">
          <div>
            <span className="eyebrow dark">
              <i />
              THE PROCESS
            </span>
            <h2>{t.how}</h2>
          </div>
          <p>{t.step2Body}</p>
        </div>
        <div className="steps">
          {steps.map((step, index) => (
            <article className="step" key={step}>
              <span className="step-number">{step}</span>
              <div className="step-line" />
              <h3>{[t.step1, t.step2, t.step3][index]}</h3>
              <p>{[t.step1Body, t.step2Body, t.step3Body][index]}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="trust-band">
        <div className="shell trust-inner">
          <div>
            <span className="eyebrow">
              <i />
              BUILT FOR YOUR BOOKS
            </span>
            <h2>{t.banks}</h2>
          </div>
          <div className="bank-list">
            <span>PDF STATEMENTS</span>
            <span>SCANNED PAGES</span>

            <span>EXCEL</span>
            <span>CSV</span>
            <span>EUROPE · EUR</span>
          </div>
        </div>
      </section>
      <section className="pricing shell" id="pricing">
        <div>
          <span className="eyebrow dark">
            <i />
            NO SURPRISES
          </span>
          <h2>{t.pricing}</h2>
          <p>{t.credit}</p>
        </div>
        <PlanPicker locale={candidate} />
      </section>
      <footer className="footer shell">
        <Link className="brand" href={`/${candidate}`}>
          <span className="brand-mark">L</span> ledgerdrop
        </Link>
        <p>{t.footer}</p>
        <span>EUROPE · EUR</span>
      </footer>
    </main>
  );
}
