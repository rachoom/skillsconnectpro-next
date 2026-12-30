'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  BriefcaseBusiness,
  Building2,
  Camera,
  Car,
  Check,
  ChevronDown,
  ClipboardList,
  FolderKanban,
  Grid2X2,
  House,
  MapPin,
  Menu,
  MessageCircle,
  Mic,
  Paintbrush,
  Sparkles,
  UserRoundCheck,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import styles from './PremiumLanding.module.css';
import { AppIntro } from './AppIntro';
import {ModuleTiles} from './ModuleTiles';
import { ThemeModeToggle } from './ThemeModeToggle';
import {ThaboAvatar} from './ThaboAvatar';
import {assistantPersonalName} from '@/services/assistantIdentity.mjs';
import { assistantName } from '@/services/marketplaceAssistant';

const services = [
  { label: 'Mechanics', icon: Car, detail: 'Vehicle service & repairs', image: '/artisans/Cards/Mechanic.png' },
  { label: 'Plumbing', icon: Wrench, detail: 'Leaks, taps & pipes', image: '/artisans/Cards/Plumbing.png' },
  { label: 'Electrical', icon: Zap, detail: 'Power, lights & repairs', image: '/artisans/Cards/Electrician.png' },
  { label: 'Cleaning', icon: Sparkles, detail: 'Homes, offices & once-offs', image: '/artisans/Cards/Cleaners.png' },
  { label: 'Painting', icon: Paintbrush, detail: 'Inside & outside', image: '/artisans/Cards/Painter.png' },
  { label: 'Tiling', icon: Grid2X2, detail: 'Floors & walls', image: '/artisans/Cards/Tilers.png' },
  { label: 'Roofing', icon: House, detail: 'Repairs & maintenance', image: '/artisans/hero-welder.jpg' },
  { label: 'General maintenance', icon: Wrench, detail: 'The everyday fixes', image: '/artisans/Cards/General Artisan.png' },
];

const steps = [
  {
    title: 'Show us what you need',
    text: 'Type it, say it or attach a photo. Our guided flow turns the need into a clear service request.',
  },
  {
    title: 'Compare suitable responses',
    text: 'See relevant providers, availability, site-visit fees and preliminary estimates in one place.',
  },
  {
    title: 'Choose. Connect. Get it done.',
    text: 'You decide who to connect with, agree on the work and keep the next steps together.',
  },
];

const questions = [
  ['What services can I request?', 'You can currently request mechanics, plumbing, electrical work, cleaning, painting, tiling, roofing and general maintenance. The local service network will continue to grow.'],
  ['What if I do not know which provider I need?', 'Start in your own words. The guided form helps identify the likely service and asks only the follow-up questions needed for a clearer request.'],
  ['Who sets the final price?', 'You and your provider agree on the final scope and price. Estimates shown during planning are preliminary, not final quotations.'],
  ['When are my contact details shared?', 'Your contact details stay private until you choose a provider and confirm the connection.'],
];


type HomeContext = {
  authenticated: boolean;
  providerAccess: boolean;
  latestProject: null | {
    id: string | number;
    title: string | null;
    category: string | null;
    status: string | null;
    locationText: string | null;
    updatedAt: string | null;
  };
};

function readableStatus(status: string | null) {
  if (!status) return 'Active project';
  return status
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

const mzansiPhrases = [
  { language: 'isiZulu', phrase: 'Siyakuxhumanisa.' },
  { language: 'Sesotho', phrase: 'Re a u hokahanya.' },
  { language: 'isiXhosa', phrase: 'Siyakudibanisa.' },
  { language: 'Afrikaans', phrase: 'Ons verbind jou.' },
];

export function PremiumLanding({ heroAssistant }: { heroAssistant?: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [languageIndex, setLanguageIndex] = useState(0);
  const [introOpen, setIntroOpen] = useState(false);
  const [homeContext, setHomeContext] = useState<HomeContext | null>(null);
  const introButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    let cancelled = false;

    const loadHomeContext = async () => {
      try {
        const response = await fetch('/api/home-context', {
          cache: 'no-store',
          credentials: 'same-origin',
        });
        if (!response.ok) return;
        const context = (await response.json()) as HomeContext;
        if (!cancelled) setHomeContext(context);
      } catch {
        // The public homepage remains fully usable when account context is unavailable.
      }
    };

    void loadHomeContext();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reducedMotion.matches) return;

    const timer = window.setInterval(() => {
      setLanguageIndex((current) => (current + 1) % mzansiPhrases.length);
    }, 3600);

    return () => window.clearInterval(timer);
  }, []);

  const activePhrase = mzansiPhrases[languageIndex];

  return (
    <main className={styles.page} data-design="premium-2026">
      {introOpen && <AppIntro onClose={() => { setIntroOpen(false); introButton.current?.focus(); }} />}
      <a className={styles.skip} href="#start-request">Skip to request a service</a>

      <nav
        className={styles.nav}
        aria-label="Primary navigation"
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            closeMenu();
            menuButton.current?.focus();
          }
        }}
      >
        <div className={styles.navStripe} aria-hidden="true" />
        <div className={styles.navInner}>
          <Link href="/" className={styles.brand} aria-label="Skills Connect Pro home">
            <Image src="/logo-new.svg" alt="Skills Connect Pro" width={220} height={58} priority />
          </Link>
          <div className={styles.desktopNav}>
            <a href="#services">Services</a>
            <Link href="/property-management" className={styles.desktopProperty}><Building2 size={15} aria-hidden="true"/> Property Management</Link>
            <Link href="/my-projects">My Projects</Link>
            <Link href="/business">For Business</Link>
            <Link href="/assistant">{assistantName}</Link>
            <Link href="/browse-providers">Find a provider</Link>
            <Link href="/plans?audience=providers">Provider plans</Link>
          </div>
          <div className={styles.navActions}>
            <ThemeModeToggle inline />
            <Link
              href={homeContext?.providerAccess ? "/artisan-business" : "/join"}
              className={styles.join}
              aria-label={homeContext?.providerAccess ? "Open your provider workspace" : "Join Skills Connect Pro as a provider"}
            >
              <span className={styles.joinIcon} aria-hidden="true">
                <Image src="/images/business/icons/contractors.webp" alt="" width={48} height={48} unoptimized />
              </span>
              <span className={styles.joinCopy}>
                <small className={styles.joinEyebrow}>{homeContext?.providerAccess ? 'YOUR BUSINESS' : 'LOCAL SKILLS · REAL OPPORTUNITIES'}</small>
                <strong className={styles.joinTitle}>
                  <span className={styles.joinFull}>{homeContext?.providerAccess ? 'Provider workspace' : 'Join as provider'}</span>
                  <span className={styles.joinCompact}>{homeContext?.providerAccess ? 'My work' : 'Join'}</span>
                </strong>
              </span>
              <ArrowRight className={styles.joinArrow} size={16} aria-hidden="true" />
            </Link>
            <button
              ref={menuButton}
              type="button"
              className={styles.menuButton}
              aria-label={menuOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={menuOpen}
              aria-controls="landing-navigation"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div id="landing-navigation" className={styles.mobileMenu}>
            <span className={styles.menuGroupTitle}>SCP APPS & WORKSPACES</span>
            <ModuleTiles compact label="SCP apps and workspaces" onChoose={closeMenu} items={[
              {id:'property',label:'Property Management',visualIcon:'properties',description:'Properties · Tenants · Rentals · Maintenance',href:'/property-management'},
              {id:'projects',label:'My Projects',visualIcon:'workspace',description:'Manage your jobs and estimates',href:'/my-projects'},
              {id:'artisan',label:'Artisan Business',visualIcon:'contractors',description:homeContext?.providerAccess?'Manage opportunities and work':'Join our provider network',href:homeContext?.providerAccess?'/artisan-business':'/join'},
              {id:'business',label:'Business Suite',visualIcon:'partners',description:'Coordinate maintenance and contractors',href:'/business'},
            ]}/>
            <span className={styles.menuGroupTitle}>EXPLORE SKILLS CONNECT PRO</span>
            <ModuleTiles compact label="Explore Skills Connect Pro" onChoose={closeMenu} items={[
              {id:'services',label:'Explore services',visualIcon:'maintenance',href:'#services'},
              {id:'how-it-works',label:'How it works',visualIcon:'documents',href:'#how-it-works'},
              {id:'providers',label:'Find a provider',visualIcon:'contractors',href:'/browse-providers'},
              {id:'assistant',label:assistantName,visualIcon:'assistant',href:'/assistant'},
              {id:'estimator',label:'Project estimator',visualIcon:'quotations',href:'/estimator'},
              {id:'plans',label:'Provider plans',visualIcon:'rent',href:'/plans?audience=providers'},
              {id:'support',label:'Help & support',visualIcon:'team',href:'#support'},
            ]}/>
          </div>
        )}
      </nav>

      <section className={styles.spotlight} aria-labelledby="home-heading">
        <picture className={styles.heroArt} aria-hidden="true">
          <source media="(max-width: 640px) and (orientation: portrait)" srcSet="/images/home-hero/property-sunset-mobile.webp" />
          <Image
            src="/images/home-hero/property-sunset-desktop.webp"
            alt=""
            className={styles.heroImage}
            fill
            unoptimized
            loading="eager"
            fetchPriority="high"
            sizes="100vw"
          />
        </picture>
        <div className={styles.scrim} aria-hidden="true" />
        <div className={styles.spotlightInner}>
          <div className={heroAssistant ? `${styles.pitch} ${styles.pitchWithAssistant}` : styles.pitch}>
            <span className={styles.location}><MapPin size={14} aria-hidden="true" /> STARTING IN EKURHULENI. BUILT FOR MZANSI.</span>
            <div className={styles.languageCarousel} aria-hidden="true">
              <span className={styles.languageLabel}>{activePhrase.language}</span>
              <span key={languageIndex} className={styles.languagePhrase}>{activePhrase.phrase}</span>
              <span className={styles.languageDots}>
                {mzansiPhrases.map((item, index) => (
                  <i key={item.language} data-active={index === languageIndex ? 'true' : 'false'} />
                ))}
              </span>
            </div>
            <h1 id="home-heading">The right skills.<br /><span>For the job at hand.</span></h1>
            <p>Connect with local service providers through one simple request.</p>
            {!heroAssistant && <Link href="/assistant" className={styles.mobileAssistantCta}>
              <span className={styles.mobileAssistantIcon}><ThaboAvatar size={48}/></span>
              <span><strong>{assistantName}</strong><small>Plan · clarify · estimate</small></span>
            </Link>}
            {heroAssistant ? (
              <div id="start-request" className={`${styles.requestHub} ${styles.heroAssistantHub}`}>
                <div className={styles.heroAssistantHeading}>
                  <span className={styles.heroAssistantIcon}><ThaboAvatar size={60} priority/></span>
                  <div>
                    <span>Conversational AI · Home &amp; marketplace</span>
                    <h2>{assistantPersonalName}</h2>
                  </div>
                </div>
                <p className={styles.heroChatIntro}>Hi, I’m Thabo. Tell me about your home or service project. Type, speak or attach a photo.</p>
                {heroAssistant}
                {homeContext?.authenticated&&<Link href="/business/property?tab=assistant" className={styles.guidedRequestLink}>Open Thabo · AI Property Manager <ArrowRight size={14} aria-hidden="true" /></Link>}
                <Link href="/get-help" className={styles.guidedRequestLink}>Use the guided form <ArrowRight size={14} aria-hidden="true" /></Link>
              </div>
            ) : <div id="start-request" className={styles.requestHub}>
              <span className={styles.requestLabel}>WHAT DO YOU NEED DONE?</span>
              <Link href="/get-help" className={styles.commandBar}>
                <span className={styles.commandIcon}><Wrench size={22} aria-hidden="true" /></span>
                <span><strong>Describe your job</strong><small>Type, speak or add a photo in the next step</small></span>
              </Link>
              <div className={styles.inputHint} aria-hidden="true">
                <span className={styles.hintMethod}><span className={styles.hintIcon}><Camera size={15} /></span>Photo</span>
                <span className={styles.hintMethod}><span className={styles.hintIcon}><Mic size={15} /></span>Voice</span>
                <span className={styles.hintNote}>Start in your own words</span>
              </div>
            </div>}
            <Link href="/browse-providers" className={styles.secondary}><span><span className={styles.browseIntro}>Prefer to explore? </span>Browse providers</span> <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </div>
      </section>

      {homeContext?.authenticated && (
        <section className={styles.returnBand} aria-label="Your Skills Connect Pro activity">
          <div className={styles.returnBandInner}>
            <span className={styles.returnMark}>
              {homeContext.latestProject ? <ClipboardList size={22} aria-hidden="true" /> : <Sparkles size={22} aria-hidden="true" />}
            </span>
            <div className={styles.returnCopy}>
              <span className={styles.returnEyebrow}>
                {homeContext.latestProject ? 'CONTINUE WHERE YOU LEFT OFF' : 'WELCOME BACK'}
              </span>
              <h2>{homeContext.latestProject?.title || 'What are we getting done today?'}</h2>
              {homeContext.latestProject ? (
                <p>
                  <span>{readableStatus(homeContext.latestProject.status)}</span>
                  {homeContext.latestProject.locationText && <> · {homeContext.latestProject.locationText}</>}
                  {homeContext.latestProject.updatedAt && <> · Updated {new Date(homeContext.latestProject.updatedAt).toLocaleDateString('en-ZA', { dateStyle: 'medium' })}</>}
                </p>
              ) : (
                <p>Your workspace is ready. Start a new request or reopen your saved projects.</p>
              )}
            </div>
            <div className={styles.returnActions}>
              {homeContext.latestProject ? (
                <Link href={`/my-projects/${homeContext.latestProject.id}`} className={styles.returnPrimary}>
                  Continue project <ArrowRight size={17} aria-hidden="true" />
                </Link>
              ) : (
                <Link href="/get-help" className={styles.returnPrimary}>
                  Start a request <ArrowRight size={17} aria-hidden="true" />
                </Link>
              )}
              <Link href="/my-projects" className={styles.returnSecondary}>My Projects</Link>
              {homeContext.providerAccess && (
                <Link href="/artisan-business" className={styles.returnProvider}>
                  <BriefcaseBusiness size={16} aria-hidden="true" /> Business workspace
                </Link>
              )}
            </div>
          </div>
        </section>
      )}

      {!heroAssistant && <section className={styles.assistantBand} aria-labelledby="assistant-heading">
        <div className={styles.assistantBandInner}>
          <span className={styles.aiMark}><ThaboAvatar size={56}/></span>
          <div><span className={styles.kicker}>A LITTLE CLARITY BEFORE YOU START</span><h2 id="assistant-heading">Big idea? Start with a smarter plan.</h2><p>Explore your home project with the {assistantName}.</p></div>
          <Link href="/assistant" className={styles.outlineButton}>Try the assistant <ArrowRight size={18} aria-hidden="true" /></Link>
        </div>
      </section>}

      <section className={styles.mzansiStatement} aria-labelledby="mzansi-heading">
        <div className={styles.mzansiCopy}>
          <span className={styles.greenKicker}>MZANSI CONNECT · STARTING IN EKURHULENI</span>
          <h2 id="mzansi-heading">Great local skills.<br />A better way to connect.</h2>
          <p>
            Skills Connect Pro brings local skill into one guided digital marketplace—making service providers
            easier to discover and giving customers a clearer, safer way to start. Built in Ekurhuleni, with a model designed to grow across Mzansi.
          </p>
          <div className={styles.mzansiPoints}>
            <span><Check size={16} /> Local skills made visible</span>
            <span><Check size={16} /> Requests organised intelligently</span>
            <span><Check size={16} /> Connections controlled by the customer</span>
          </div>
        </div>
        <div className={styles.mzansiVisual}>
          <Image src="/artisans/Cards/builders.png" alt="Builders working on a property" fill sizes="(max-width: 640px) calc(100vw - 40px), (max-width: 1280px) 48vw, 584px" />
          <div className={styles.networkCard}>
            <span><span className={styles.liveDot} /> LOCAL NETWORK</span>
            <strong>Rooted in Mzansi.<br />Built around you.</strong>
          </div>
        </div>
      </section>

      <section id="services" className={styles.section}>
        <div className={styles.headingRow}>
          <div><span className={styles.kicker}>THE RIGHT SKILLS, CLOSER TO YOU</span><h2>What can we connect you with?</h2></div>
          <Link href="/get-help">Not sure? Describe the job <ArrowRight size={17} /></Link>
        </div>
        <div className={styles.serviceGrid}>
          {services.map(({ label, icon: Icon, detail, image }) => (
            <Link key={label} href={`/get-help?service=${encodeURIComponent(label)}`} className={styles.serviceTile}>
              <Image src={image} alt="" fill sizes="(max-width: 640px) calc((100vw - 52px) / 2), (max-width: 900px) calc((100vw - 80px) / 2), (max-width: 1280px) calc((100vw - 112px) / 4), 292px" className={styles.serviceImage} />
              <span className={styles.serviceShade} aria-hidden="true" />
              <Icon size={24} className={styles.serviceIcon} />
              <strong>{label}</strong>
              <small>{detail}</small>
              <ArrowRight size={17} className={styles.tileArrow} />
            </Link>
          ))}
        </div>
      </section>

      <section id="how-it-works" className={`${styles.section} ${styles.process}`}>
        <div className={styles.headingRow}>
          <div><span className={styles.kicker}>LESS SEARCHING. MORE PROGRESS.</span><h2>A smarter route from need to done.</h2></div>
          <button type="button" ref={introButton} className={styles.introButton} onClick={() => setIntroOpen(true)}>Watch the introduction <ArrowRight size={16} aria-hidden="true" /></button>
        </div>
        <div className={styles.stepGrid}>
          {steps.map((step, index) => (
            <article key={step.title}>
              <span className={styles.stepNumber}>0{index + 1}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.planning}>
        <div className={styles.planningImage}>
          <Image src="/calculator-planning-desk.jpg" alt="Tools and plans for a home improvement project" fill sizes="(max-width: 640px) calc(100vw - 40px), (max-width: 1280px) 48vw, 584px" />
          <span className={styles.imageTag}><Sparkles size={14} /> AI-ASSISTED PLANNING</span>
        </div>
        <div className={styles.planningCopy}>
          <span className={styles.kicker}><Sparkles size={15} /> SPECIALIST TOOL · HOME IMPROVEMENT</span>
          <h2>Plan the job before you price the job.</h2>
          <p>
            Use the {assistantName} to clarify the work, analyse a project photo and explore a
            preliminary estimate—then move into the provider marketplace when you are ready.
          </p>
          <Link href="/assistant" className={styles.primary}>Open the assistant <ArrowRight size={18} /></Link>
          <small>Planning guidance and estimates are preliminary. Final prices are agreed directly with your provider.</small>
        </div>
      </section>

      <section id="support" className={styles.section}>
        <div className={styles.headingRow}>
          <div><span className={styles.kicker}>GOOD TO KNOW</span><h2>A little clarity before you connect.</h2></div>
        </div>
        <div className={styles.faqs}>
          {questions.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}<ChevronDown size={19} /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
        <div className={styles.support}>
          <div><MessageCircle size={24} /><span><strong>Prefer a human?</strong><small>We can help you find the right next step.</small></span></div>
          <a href="https://wa.me/27697026088" target="_blank" rel="noreferrer">WhatsApp support <ArrowRight size={18} /></a>
        </div>
      </section>

      {homeContext?.providerAccess ? (
        <section className={`${styles.provider} ${styles.providerActive}`}>
          <div>
            <span className={styles.greenKicker}>YOUR PROVIDER BUSINESS</span>
            <h2>Ready for your next opportunity?</h2>
            <p>Open your Artisan Business Workspace to review opportunities, active jobs and provider-plan access.</p>
          </div>
          <div className={styles.providerActions}>
            <Link href="/plans?audience=providers" className={styles.providerPlans}>Manage provider plan</Link>
            <Link href="/artisan-business" className={styles.primary}>Open business workspace <ArrowRight size={18} /></Link>
          </div>
        </section>
      ) : (
        <section className={styles.provider}>
          <div><span className={styles.greenKicker}>FOR MZANSI&apos;S SKILLED PROFESSIONALS</span><h2>Good at what you do?</h2><p>Join the local provider network and put your skills where customers can find them. Your first three customer opportunities are on us.</p></div>
          <div className={styles.providerActions}><Link href="/plans?audience=providers" className={styles.providerPlans}>View provider plans</Link><Link href="/join" className={styles.primary}>Join as provider <ArrowRight size={18} /></Link></div>
        </section>
      )}

      <nav className={styles.mobileDock} aria-label="Quick actions">
        <Link href="/get-help" className={styles.dockItem}>
          <Wrench size={18} aria-hidden="true" />
          <span>Get help</span>
        </Link>
        <Link href="/my-projects" className={styles.dockItem}>
          <ClipboardList size={18} aria-hidden="true" />
          <span>Projects</span>
        </Link>
        <Link href="/business/property" className={`${styles.dockItem} ${styles.propertyDockItem}`} aria-label="Property Management" title="Open Property Management">
          <Building2 size={21} aria-hidden="true" />
          <span>Property</span>
        </Link>
        <Link href="/business" className={`${styles.dockItem} ${styles.businessDockItem}`} aria-label="Business Suite">
          <BriefcaseBusiness size={18} aria-hidden="true" />
          <span>Business<br />Suite</span>
        </Link>
        {homeContext?.providerAccess ? (
          <Link href="/artisan-business" className={styles.dockItem}>
            <BriefcaseBusiness size={18} aria-hidden="true" />
            <span>My work</span>
          </Link>
        ) : (
          <Link href="/sign-in" className={styles.dockItem}>
            <House size={18} aria-hidden="true" />
            <span>Account</span>
          </Link>
        )}
      </nav>

      <footer className={styles.footer}>
        <Link href="/" className={styles.brand} aria-label="Skills Connect Pro home"><Image src="/logo-new.svg" alt="Skills Connect Pro" width={220} height={58} /></Link>
        <div><Link href="/get-help">Request a service</Link><Link href="/browse-providers">Find a provider</Link><Link href="/business">For Business</Link><Link href="/assistant">{assistantName}</Link><Link href="/plans?audience=providers">Provider plans</Link><Link href="/terms">Terms</Link><Link href="/privacy-policy">Privacy</Link></div>
        <p>Starting in Ekurhuleni. Built to grow across Mzansi. Customers contract directly with independent providers.</p>
      </footer>
    </main>
  );
}
