import { getUpcomingPlan, propertyPlanCodes } from '@/services/publicPlanOffers.mjs';
import { planRand } from '@/services/planPrices.mjs';
import type { ComponentType, ReactNode } from 'react';
import type { Metadata } from 'next';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowDown, ArrowRight, BriefcaseBusiness, Check, ChevronDown, ClipboardCheck, HardHat, House, Layers3, ShieldCheck, Sparkles, Ticket } from 'lucide-react';
import { providerPlans } from '@/app/provider-plans/planCatalog';
import { ThemeModeToggle } from '@/components/ThemeModeToggle';
import { hardwareQuotesEnabled } from '@/services/hardwareFeature';
import { customerPlanBenefits } from '@/services/planPresentation';
import styles from './plans-hero.module.css';

export const metadata: Metadata = {
  title: 'Plans | Skills Connect Pro',
  description: 'Compare homeowner, provider and property management plans on Skills Connect Pro.',
};

const customerPlans = [
  { code: 'free', name: 'Free', price: 'R0', cadence: 'Free to start', summary: 'Request services whenever needed, track your budget and find suitable providers.', cta: 'Start for free', icon: House, accent: 'green', topFeatures: [2, 5, 6] },
  { code: 'basic_30', name: 'Basic', price: 'R'+planRand.basic_30, cadence: 'Once-off · 30 days', summary: 'Keep quotes, receipts and work photos together for a focused project.', cta: 'Choose Basic', icon: ClipboardCheck, accent: 'blue', topFeatures: [1, 2, 3] },
  { code: 'personal_gold_monthly', name: 'Personal Gold', price: 'R'+planRand.personal_gold_monthly, cadence: 'Monthly · Coming soon', summary: 'Ongoing support for managing household projects and maintenance.', cta: 'View Gold plan', icon: Sparkles, accent: 'gold', topFeatures: [0, 1, 2], featured: true },
] as const;

const propertyPlans = propertyPlanCodes.map((code, index) => ({
  code, ...getUpcomingPlan(code)!,
  icon: index===0 ? House : index===1 ? Layers3 : BriefcaseBusiness,
  accent: index===0 ? 'blue' : index===1 ? 'gold' : 'violet',
  featured: index===1,
}));

const providerAccents = {
  starter: { icon: HardHat, accent: 'blue' },
  growth: { icon: Sparkles, accent: 'gold', featured: true },
  pro: { icon: BriefcaseBusiness, accent: 'violet' },
} as const;

const packAccents: Record<string, string> = {
  'lead-pack-4': 'blue',
  'lead-pack-10': 'gold',
  'lead-pack-25': 'violet',
};

const customerColumns = customerPlans.map(plan => ({
  name: plan.name,
  accent: plan.accent,
}));

const customerComparison = [
  ['Price', ...customerPlans.map(plan => plan.price)],
  ['Access period', 'Free', '30 days', 'Monthly (coming soon)'],
  ['Private project access', 'Included', 'Included', 'To be confirmed'],
  ['AI Project Assistant', 'Included', 'Included', 'To be confirmed'],
  ['Photo analyses', '1', '2', 'To be confirmed'],
  ['Service requests and project workspaces', 'Unlimited', 'Unlimited', 'To be confirmed'],
  ['Documents per project', '5', '20', 'To be confirmed'],
  ['Maximum document size', '5 MB', '10 MB', 'To be confirmed'],
  ['Storage per project', '25 MB', '200 MB', 'To be confirmed'],
  ['Total account document storage', '25 MB', '200 MB', 'To be confirmed'],
  ['Materials estimates and editable lists', 'Included', 'Included', 'To be confirmed'],
  ['Expenses and budgets', 'Included', 'Included', 'To be confirmed'],
  ['Find and contact artisans', 'Included', 'Included', 'To be confirmed'],
  ['Milestone tracking', '—', '—', 'To be confirmed'],
];

function FeatureList({ items }: { items: readonly string[] }) {
  return (
    <ul className={styles.features}>
      {items.map(item => <li key={item}><Check size={16} aria-hidden="true" /><span>{item}</span></li>)}
    </ul>
  );
}

function PlanCard({ id, name, price, cadence, summary, cta, href, icon: Icon, accent, featured = false, highlights, more }: {
  id: string;
  name: string;
  price: string;
  cadence: string;
  summary: string;
  cta: string;
  href: string;
  icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  accent: string;
  featured?: boolean;
  highlights: readonly string[];
  more?: readonly string[];
}) {
  return (
    <article id={id} aria-labelledby={`${id}-title`} className={`${styles.card} ${styles.tier}`} data-accent={accent} data-featured={featured || undefined}>
      <div className={styles.cardLead}>
        <div className={styles.cardHeader}>
          <span className={styles.cardIcon}><Icon size={22} aria-hidden /></span>
          <h3 id={`${id}-title`}>{name}</h3>
        </div>
        <p className={styles.price}><strong>{price}</strong><span>{cadence}</span></p>
      </div>
      <div className={styles.cardBody}>
        <p className={styles.summary}>{summary}</p>
        <Link className={styles.selectPlan} href={href}>
          {cta}<span className={styles.actionIcon}><ArrowRight size={17} aria-hidden="true" /></span>
        </Link>
        <FeatureList items={highlights} />
        {more && more.length > 0 && (
          <details className={styles.more}>
            <summary>More features<span className={styles.srOnly}> for {name}</span><ChevronDown size={17} aria-hidden="true" /></summary>
            <FeatureList items={more} />
          </details>
        )}
      </div>
    </article>
  );
}

function PlanShortcuts({ plans }: { plans: Array<{ id: string; name: string; price: string; accent: string }> }) {
  return (
    <nav className={styles.shortcuts} aria-label="Jump to a plan">
      {plans.map(plan => (
        <a key={plan.id} className={styles.tier} data-accent={plan.accent} href={`#${plan.id}`}>
          <span>{plan.name}</span>
          <span><strong>{plan.price}</strong><ArrowDown size={14} aria-hidden="true" /></span>
        </a>
      ))}
    </nav>
  );
}

function Comparison({ id, title, rows }: { id: string; title: string; rows: string[][] }) {
  return (
    <section id={id} className={styles.compare} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <div className={styles.tableFrame}>
        <table aria-labelledby={`${id}-title`}>
          <thead><tr><th scope="col">Feature</th>{customerColumns.map(({ name, accent }) => (
            <th scope="col" key={name} className={styles.tier} data-accent={accent}>{name}</th>
          ))}</tr></thead>
          <tbody>{rows.map(([feature, ...values]) => (
            <tr key={feature}>
              <th scope="row">{feature}</th>
              {values.map((value, index) => <td key={customerColumns[index].name}>{value === '—' ? <><span aria-hidden="true">—</span><span className={styles.srOnly}>Not included</span></> : value}</td>)}
            </tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

function PlanSection({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section id={id} className={styles.planSection} aria-labelledby={`${id}-title`}>
      <header className={styles.sectionHeading}><h2 id={`${id}-title`}>{title}</h2><p>{note}</p></header>
      {children}
    </section>
  );
}

export default async function PlansPage({ searchParams }: { searchParams: Promise<{ provider?: string; audience?: string }> }) {
  const params = await searchParams;
  const providerId = params.provider && /^\d+$/.test(params.provider) ? params.provider : '';
  const propertyView = params.audience === 'property';
  const audience = propertyView ? 'property' : params.audience === 'providers' ? 'providers' : 'homeowners';
  const providerView = audience === 'providers';
  const providerParam = providerId ? `&provider=${encodeURIComponent(providerId)}` : '';
  const providerCheckoutHref = (slug: string) => `/provider-checkout?plan=${encodeURIComponent(slug)}${providerParam}`;
  const subscriptions = providerPlans.filter(plan => plan.kind === 'subscription');
  const packs = providerPlans.filter(plan => plan.kind === 'lead_pack');
  const hardware = hardwareQuotesEnabled();
  const subscriptionAccent = (slug: string) => providerAccents[slug as keyof typeof providerAccents] ?? providerAccents.starter;

  return (
    <main className={styles.page}>
      <header className={styles.siteHeader}>
        <div className={styles.topBar}>
          <Link href="/" className={styles.brand} aria-label="Skills Connect Pro home"><Image src="/logo-new.svg" width={160} height={42} alt="Skills Connect Pro" /></Link>
          <ThemeModeToggle inline />
        </div>
      </header>

      <div className={styles.shell}>
        <section className={styles.hero} aria-labelledby="plans-title">
          <div className={styles.heroCopy}>
            <nav className={styles.audiences} aria-label="Choose a plan audience">
              <Link aria-current={audience === 'homeowners' ? 'page' : undefined} href={`/plans?audience=homeowners${providerParam}`}><House size={17} aria-hidden="true" />Homeowner</Link>
              <Link aria-current={providerView ? 'page' : undefined} href={`/plans?audience=providers${providerParam}`}><HardHat size={17} aria-hidden="true" />Provider</Link>
              <Link aria-current={propertyView ? 'page' : undefined} href={`/plans?audience=property${providerParam}`}><Layers3 size={17} aria-hidden="true" />Property</Link>
            </nav>
            <h1 id="plans-title">{propertyView ? 'Property management plans' : providerView ? 'Provider plans' : 'Homeowner plans'}</h1>
            <p>{propertyView ? 'Compare monthly pricing for your portfolio. These plans are coming soon.' : providerView ? 'Start with your free Business Workspace. Choose monthly access or buy lead credits when you need more opportunities.' : 'Start free, buy a 30-day Basic pass or explore the upcoming Personal Gold subscription.'}</p>
            <div className={styles.heroActions}>
              <a href={`#${audience}`} className={styles.primaryJump}>See {providerView ? 'monthly plans' : 'plans'}<ArrowDown size={16} aria-hidden="true" /></a>
              <a href={propertyView ? '#larger-portfolios' : providerView ? '#lead-packs' : '#compare-homeowner'} className={styles.secondaryJump}>{propertyView ? 'Larger portfolios' : providerView ? 'View lead packs' : 'Compare features'}</a>
            </div>
          </div>
          <div className={styles.heroArt} aria-hidden="true">
            <Image src={providerView ? '/plan-backgrounds/plans-township-growth.webp' : '/plan-backgrounds/plans-hero-homeowner-artisan.webp'} alt="" fill sizes="(min-width: 900px) 42vw, 0px" />
          </div>
        </section>

        {propertyView ? (
          <>
            <PlanSection id="property" title="Monthly plans" note="View plan details and explore the workspace. Online subscription payments are coming soon.">
              <div className={styles.cardGrid}>
                {propertyPlans.map(plan => <PlanCard key={plan.code} id={plan.code} name={plan.name} price={'R'+plan.price} cadence="Monthly · Coming soon" summary={plan.summary} cta={'View '+plan.name} href={'/plans/'+plan.code} highlights={plan.highlights} icon={plan.icon} accent={plan.accent} featured={plan.featured}/>)}
              </div>
            </PlanSection>
            <details id="larger-portfolios" className={styles.extraOffers}><summary>Custom commercial services</summary><p>These options are priced separately and are not available for online purchase.</p>
              <div className={styles.cardGrid}>
                <article className={styles.upcoming}><h3>Enterprise</h3><p>From <strong>R{planRand.enterprise.toLocaleString('en-ZA')}</strong> per month</p></article>
                <article className={styles.upcoming}><h3>Managed Maintenance</h3><p>From <strong>R{planRand.managed_maintenance.toLocaleString('en-ZA')}</strong></p></article>
                <article className={styles.upcoming}><h3>Developer Partnership</h3><p>By agreement</p></article>
              </div>
            </details>
          </>
        ) : providerView ? (
          <>
            <PlanSection id="providers" title="Monthly subscriptions" note="Your free workspace includes business insights, availability controls and achievement tracking. Complimentary leads are limited; paid plans extend access to new opportunities, not guaranteed jobs.">
              <PlanShortcuts plans={subscriptions.map(plan => ({ id: plan.slug, name: plan.name, price: plan.price, accent: subscriptionAccent(plan.slug).accent }))} />
              <div className={styles.cardGrid}>
                {subscriptions.map(plan => (
                  <PlanCard key={plan.slug} id={plan.slug} name={plan.name} price={plan.price} cadence={plan.cadence} summary={plan.audience} cta={`Choose ${plan.name}`} href={providerCheckoutHref(plan.slug)} highlights={plan.included} {...subscriptionAccent(plan.slug)} />
                ))}
              </div>
            </PlanSection>

            <details id="lead-packs" className={styles.extraOffers}><summary>Additional lead credits (once-off)</summary><p>Each credit unlocks an opportunity brief and response tools. Buy credits as you need them, with no monthly commitment.</p>
              <div className={styles.packGrid}>
                {packs.map(pack => (
                  <article key={pack.slug} className={`${styles.pack} ${styles.tier}`} data-accent={packAccents[pack.slug] ?? 'gold'}>
                    <span className={styles.cardIcon}><Ticket size={21} aria-hidden="true" /></span>
                    <div><h3>{pack.name}</h3><p><strong>{pack.price}</strong> <span>{pack.cadence}</span></p></div>
                    <Link href={providerCheckoutHref(pack.slug)} className={styles.packLink} aria-label={`Choose ${pack.name}`}>Choose<ArrowRight size={16} aria-hidden="true" /></Link>
                  </article>
                ))}
              </div>
            </details>
          </>
        ) : (
          <>
            <PlanSection id="homeowners" title="Choose your project access" note="Basic lasts 30 days and does not renew automatically. Personal Gold is coming soon.">
              <PlanShortcuts plans={customerPlans.map((plan, index) => ({ id: plan.code, name: customerColumns[index].name, price: plan.price, accent: plan.accent }))} />
              <div className={styles.cardGrid}>
                {customerPlans.map(plan => {
                  const features: string[] = plan.code==='personal_gold_monthly' ? getUpcomingPlan(plan.code)!.highlights : [...customerPlanBenefits[plan.code], ...(hardware ? ['Hardware quotation requests'] : [])];
                  const highlights = plan.topFeatures.map(index => features[index]);
                  const more = features.filter(feature => !highlights.includes(feature));
                  return <PlanCard key={plan.code} id={plan.code} name={plan.name} price={plan.price} cadence={plan.cadence} summary={plan.summary} cta={plan.cta} icon={plan.icon} accent={plan.accent} featured={'featured' in plan} href={plan.code === 'free' ? '/assistant' : plan.code==='personal_gold_monthly' ? '/plans/personal_gold_monthly' : `/customer-checkout?plan=${plan.code}`} highlights={highlights} more={more} />;
                })}
              </div>
            </PlanSection>
            <Comparison id="compare-homeowner" title="Compare homeowner plan features" rows={hardware ? [...customerComparison, ['Hardware quote requests', '1', '3', 'To be confirmed']] : customerComparison} />
          </>
        )}

        <footer className={styles.footer}>
          <p><ShieldCheck size={17} aria-hidden="true" /> {propertyView ? 'Viewing these plans does not change your property workspace.' : providerView ? 'Paid provider access activates after PayFast confirms payment.' : 'Paid passes cover planning and workspace access. Your provider quotes separately for the work.'}</p>
          <div><Link href="/terms">Terms</Link><Link href="/privacy-policy">Privacy</Link></div>
        </footer>
      </div>
    </main>
  );
}
