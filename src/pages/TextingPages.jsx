import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import axios from 'axios';

// Per-company texting pages (David 2026-12-18, texting plan item 4): ONE template, each company's
// own address: /texting/<slug>/privacy | /terms | /opt-in. "UltimatePro provides messaging for
// <Company>". Nothing on the company's own website. Data: GET /api/public/texting/:slug (no login).
const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000') + '/api';
const UPDATED = 'December 18, 2026';

// David 2026-12-23: say only the ways this company's customers really agree to texts
// (consent_methods from the page row: 'phone' = by phone or in person, 'form', 'online').
const ways = (c) => (Array.isArray(c.consent_methods) && c.consent_methods.length ? c.consent_methods : ['phone', 'form', 'online']);
function joinWays(c) {
  const w = ways(c);
  const parts = [w.includes('phone') && 'by phone or in person', w.includes('form') && 'on a signed form', w.includes('online') && 'by ticking the box on our online booking form'].filter(Boolean);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} or ${parts[parts.length - 1]}` : parts[0];
}

function Section({ title, children }) {
  return (
    <section className="mb-8">
      <h2 className="text-lg font-semibold text-ink mb-3">{title}</h2>
      <div className="text-ink text-sm leading-relaxed space-y-3">{children}</div>
    </section>
  );
}

function Contact({ c }) {
  return (
    <p>
      {c.legal_name || c.name}
      {c.address ? <><br />{c.address}</> : null}
      {c.email ? <><br />Email: {c.email}</> : null}
      {c.phone ? <><br />Phone: {c.phone}</> : null}
    </p>
  );
}

function Privacy({ c }) {
  const n = c.name;
  return (
    <>
      <Section title="1. Who we are">
        <p>{c.legal_name || n} ("{n}", "we") is a home service business. UltimatePro provides messaging for {n}: {n} uses the UltimatePro field service software to send its own customers text messages about their service. This policy covers text messages from {n}.</p>
      </Section>
      <Section title="2. What we collect">
        <p>When you request service, book an appointment or do business with {n}, we collect your name, phone number, email address, service address and the details of your job (appointments, estimates, invoices and payments).</p>
      </Section>
      <Section title="3. How we use it">
        <p>We use your phone number only to send you text messages about your service: {c.use_case_text}. We do not send marketing texts.</p>
      </Section>
      <Section title="4. Text messages">
        <p><strong>Message frequency varies</strong>, typically 1 to 5 messages per job. <strong>Message and data rates may apply.</strong> Reply <strong>STOP</strong> to any message to opt out; you will get one confirmation and no further texts unless you reply <strong>START</strong>. Reply <strong>HELP</strong> for help, or contact us below. Carriers are not liable for delayed or undelivered messages.</p>
        <p><strong>No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.</strong> Text messaging opt-in data and consent will not be shared with any third parties. All categories of information above exclude text messaging originator opt-in data and consent.</p>
      </Section>
      <Section title="5. Who we share with">
        <p>We share your information only with service providers who help us run the business (UltimatePro, which hosts our software and sends our texts, and our payment processor), only to provide your service, and never your texting opt-in data or consent.</p>
      </Section>
      <Section title="6. How long we keep it">
        <p>We keep your information while you are our customer and as the law requires. We keep a record of when and how you agreed to texts, and when you opted out.</p>
      </Section>
      <Section title="7. Contact us"><Contact c={c} /></Section>
    </>
  );
}

function Terms({ c }) {
  const n = c.name;
  return (
    <>
      <Section title="Text message terms">
        <p><strong>Program:</strong> {n} texts its customers about their service: {c.use_case_text}. UltimatePro provides messaging for {n}.</p>
        <p><strong>How you join:</strong> you agree when you give {n} your number to request service and say yes to texts ({joinWays(c)}). See <Link className="text-blue hover:underline" to={`/texting/${c.slug}/opt-in`}>how you agree to texts</Link>. Agreeing is not a condition of any purchase.</p>
        <p><strong>Frequency:</strong> message frequency varies, typically 1 to 5 messages per job.</p>
        <p><strong>Cost:</strong> message and data rates may apply.</p>
        <p><strong>Opt out:</strong> reply <strong>STOP</strong> at any time. You will receive one message confirming you are unsubscribed. Reply <strong>START</strong> to join again.</p>
        <p><strong>Help:</strong> reply <strong>HELP</strong>, or contact us below.</p>
        <p>Carriers are not liable for delayed or undelivered messages.</p>
        <p><strong>Privacy:</strong> see our <Link className="text-blue hover:underline" to={`/texting/${c.slug}/privacy`}>privacy policy</Link>. No mobile information will be shared with third parties or affiliates for marketing or promotional purposes.</p>
      </Section>
      <Section title="Contact"><Contact c={c} /></Section>
    </>
  );
}

function OptIn({ c }) {
  const n = c.name;
  return (
    <>
      <Section title={`How customers agree to texts from ${n}`}>
        <p>{n} texts only customers who agreed. {ways(c).length > 1 ? 'Customers agree in one of these ways' : 'Customers agree this way'}, and {n} keeps a record of the date, the method and the staff member:</p>
        <ul className="list-disc pl-6 space-y-2">
          {ways(c).includes('phone') && <li><strong>By phone or in person:</strong> when you call or meet {n} to request service, our staff reads this and records your answer:
            <blockquote className="border-l-4 border-blue bg-blue-50 px-4 py-3 my-2 rounded-r-lg italic">"Is it okay if {n} texts you at this number about your service: {c.use_case_text}? Message frequency varies, about 1 to 5 messages per job. Message and data rates may apply. Reply STOP anytime to opt out, HELP for help."</blockquote>
            Only a clear yes is recorded.</li>}
          {ways(c).includes('form') && <li><strong>On a signed form:</strong> our service agreement has an unticked box with the same words.</li>}
          {ways(c).includes('online') && <li><strong>Online:</strong> our online booking form has an unticked box: "I agree to receive text messages from {n} about my appointment, technician arrival, estimates, invoices and payments. Message frequency varies (about 1 to 5 per job). Message and data rates may apply. Reply STOP to opt out, HELP for help. Consent is not required to book."</li>}
        </ul>
        <p>Reply <strong>STOP</strong> to opt out at any time; {n}'s record changes to opted out. Reply <strong>HELP</strong> for help.</p>
        <p>See the <Link className="text-blue hover:underline" to={`/texting/${c.slug}/terms`}>text message terms</Link> and <Link className="text-blue hover:underline" to={`/texting/${c.slug}/privacy`}>privacy policy</Link>. Opt-in data and consent are never shared with third parties.</p>
      </Section>
      <Section title="Contact"><Contact c={c} /></Section>
    </>
  );
}

const PAGES = { privacy: ['Privacy Policy', Privacy], terms: ['Text Message Terms', Terms], 'opt-in': ['How You Agree to Texts', OptIn] };

export default function TextingPages() {
  const { slug, page } = useParams();
  const [c, setC] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    axios.get(`${API}/public/texting/${encodeURIComponent(slug)}`)
      .then((r) => setC(r.data))
      .catch(() => setErr('This page was not found.'));
  }, [slug]);
  const entry = PAGES[page];
  if (!entry || err) return <div className="min-h-screen bg-card p-8 text-ink" data-testid="texting-page-missing">This page was not found.</div>;
  if (!c) return <div className="min-h-screen bg-card p-8 text-muted">Loading…</div>;
  const [title, Body] = entry;
  return (
    <div className="min-h-screen bg-card" data-testid="texting-page">
      <header className="border-b border-hairline bg-card">
        <div className="max-w-3xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-bold text-ink">{c.name}</h1>
          <nav className="flex gap-4 text-sm">
            <Link to={`/texting/${c.slug}/privacy`} className="text-blue hover:underline">Privacy</Link>
            <Link to={`/texting/${c.slug}/terms`} className="text-blue hover:underline">Terms</Link>
            <Link to={`/texting/${c.slug}/opt-in`} className="text-blue hover:underline">Opt-in</Link>
          </nav>
        </div>
      </header>
      <main className="max-w-3xl mx-auto px-4 py-8">
        <h1 className="text-2xl font-bold text-ink mb-1">{title}</h1>
        <p className="text-sm text-muted mb-1">{c.name}. UltimatePro provides messaging for {c.name}.</p>
        <p className="text-sm text-muted mb-8">Last updated: {UPDATED}</p>
        <Body c={c} />
      </main>
    </div>
  );
}
