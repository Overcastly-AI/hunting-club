// Sample Operator area data for the in-memory club service (the tests and the web admin's demo):
// the site's visit counts and contact messages.
import type { ContactMessageRecord, SiteVisitsReport } from '../operator';
import { SITE_VISITS_REPORT } from '../operator';
import { SHARE_REFS, type ShareRef } from '../shareLinks';
import { type CountedPath, utcDaySpan } from '../site/siteAnalytics';
import { FORM_SOURCES, type FormSource } from '../site/siteForms';

/**
 * A visit-count report for the `days` UTC days ending on `at`'s day: each day's page views from
 * `viewsOn` (most first), and `referrers` as given, the shared links' views by tag (`shares`,
 * none by default: every tag at zero, as the route reports it) and the beta list forms sent by
 * page (`sends`, the same).
 */
export function siteVisitsReport(
  at: Date,
  days: number,
  viewsOn: (day: number) => { path: CountedPath; views: number }[],
  tallies: {
    referrers?: SiteVisitsReport['referrers'];
    shares?: Partial<Record<ShareRef, number>>;
    sends?: Partial<Record<FormSource, number>>;
  } = {},
): SiteVisitsReport {
  const { referrers = [], shares = {}, sends = {} } = tallies;
  const span = utcDaySpan(at, days);
  return {
    from: span[0]!,
    to: span[span.length - 1]!,
    days: span.map((day, i) => ({
      day,
      paths: viewsOn(i)
        .filter((p) => p.views > 0)
        .sort((a, b) => b.views - a.views),
    })),
    referrers,
    shareLinks: SHARE_REFS.map((share) => ({ share, views: shares[share] ?? 0 })),
    formSources: FORM_SOURCES.map((source) => ({ source, sends: sends[source] ?? 0 })),
  };
}

/** How often each page is opened in the samples (the home page most; /join a bare count). */
const SAMPLE_PAGE_WEIGHTS: readonly [CountedPath, number][] = [
  ['/', 22],
  ['/features', 10],
  ['/pricing', 8],
  ['/download', 7],
  ['/clubs', 5],
  ['/faq', 3],
  ['/join', 2],
  ['/contact', 1],
];

/**
 * A believable month of the site's visit counts ending on `at`'s day, for the Operator area: a
 * steady climb toward the season, busier weekends, one quiet day with nothing counted (the third),
 * and the sites hunters come from. Fixed numbers, so screenshots and tests repeat.
 */
export function sampleSiteVisits(at: Date, days: number = SITE_VISITS_REPORT.defaultDays) {
  const span = utcDaySpan(at, days);
  return siteVisitsReport(
    at,
    days,
    (i) => {
      if (i === 2) return [];
      const weekend = [0, 6].includes(new Date(`${span[i]!}T00:00:00.000Z`).getUTCDay());
      const climb = 0.6 + (0.8 * i) / days;
      return SAMPLE_PAGE_WEIGHTS.map(([path, weight], n) => ({
        path,
        views: Math.round(
          weight * climb * (weekend ? 1.5 : 1) * (0.7 + ((i * 7 + n * 5) % 7) / 10),
        ),
      }));
    },
    {
      referrers: [
        { host: 'www.google.com', views: 412 },
        { host: 'www.facebook.com', views: 168 },
        { host: 'meshtastic.org', views: 97 },
        { host: 'www.reddit.com', views: 64 },
        { host: 'forum.example.org', views: 23 },
        { host: 'duckduckgo.com', views: 11 },
      ],
      shares: { share: 57, party: 18, invite: 31 },
      sends: { home: 41, download: 26, clubs: 12, features: 9, pricing: 7 },
    },
  );
}

/**
 * Contact messages as hunters and club admins send them from the site (newest `at` first, an
 * hour apart), for the Operator area. `count` past the samples repeats them, older each time.
 */
export function sampleContactMessages(at: number, count = 6): ContactMessageRecord[] {
  const samples = [
    {
      name: 'Wade Pruitt',
      email: 'wade.pruitt@example.com',
      message:
        'Our club runs 14 members on 900 acres in Pike County. Do guests need their own radio, or can they ride along on a member’s?',
    },
    {
      name: 'Carla Benson',
      email: 'cbenson@example.net',
      message:
        'Is there a way to move a stand after the season opens without re-sending the Club QR code to everyone?',
    },
    {
      name: 'Hollis Grant',
      email: 'hollis@example.org',
      message: 'Which Meshtastic radios have you tested with? I have two Heltec V3s and a T-Echo.',
    },
    {
      name: 'Dee Marsh',
      email: 'dee.marsh@example.com',
      message:
        'Signed up for the beta list last week. Any idea when the beta opens for club members?\n\nThanks for building this.',
    },
    {
      name: 'Ray Odom',
      email: 'rayodom@example.com',
      message: 'Can the club president hand billing to our treasurer without leaving the club?',
    },
    {
      name: 'June Tillman',
      email: 'jtillman@example.net',
      message: 'Map packs worked great in the bottoms with no signal. Can we get a hybrid basemap?',
    },
  ];
  return Array.from({ length: count }, (_, i) => ({
    id: `0c0ffee0-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    ...samples[i % samples.length]!,
    createdAt: new Date(at - i * 3_600_000).toISOString(),
  }));
}
