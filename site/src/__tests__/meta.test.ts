// @vitest-environment jsdom
// Every page's exact title and description, as the launch lead set them (launch order S3). The
// headings: headings.test.ts.
import { ROUTES } from '../routes';

/**
 * Word for word from order S3 (2026-12-11), with the name Overcastly (2026-12-11 rename), and S5;
 * /about's (S6) written to the same rules.
 */
const LAUNCH_META = {
  '/': [
    'Hunting Club App, No Cell Service Needed | Overcastly',
    'See your whole club or hunting party on one live map, with stand check-in, chat and overdue alerts over Meshtastic radios. Free for hunters. iPhone beta.',
  ],
  '/clubs': [
    'Hunting Club App: Stand Sign-In Board | Overcastly',
    'Replace the paper sign-in sheet. Who is in which stand, who is not back, the roster and guest passes, with no cell service. $100/yr for the whole club.',
  ],
  '/features': [
    'Offline Hunting App: Map, Check-In, Chat | Overcastly',
    'A live party map, stand check-in, radio chat, overdue alerts and a harvest log that work with no cell service. See what is free and what clubs add.',
  ],
  '/pricing': [
    'Pricing: Free for Hunters, $100/yr per Club | Overcastly',
    'Hunters and parties of up to 3 use Overcastly free. A club pays $100 a year or $10 a month, members pay nothing, with a 14-day free trial.',
  ],
  '/download': [
    'Join the iPhone Beta | Overcastly',
    'Overcastly is in beta on iPhone. Join the list to hear when testing opens and when it is in the App Store, and see which Meshtastic radio you need.',
  ],
  '/radios': [
    'Best Meshtastic Radios for Hunting | Overcastly',
    'Which Meshtastic GPS radio to buy for off-grid hunting: pocket cards, e-ink handhelds, waterproof nodes and high-ground relays, with real prices.',
  ],
  '/faq': [
    'FAQ: Cell Service, Meshtastic Radios, Clubs | Overcastly',
    'Do you need cell service? Which Meshtastic radio? How far does it reach? What does a club pay? Plain answers about Overcastly.',
  ],
  '/about': [
    'About: Off-Grid Hunting Safety, No Ads | Overcastly',
    'Why we build Overcastly: getting hunters home with no cell service and retiring the paper sign-in sheet. Free for hunters, $100/yr per club.',
  ],
  '/contact': [
    'Contact Overcastly | hello@overcastly.com',
    'Questions about the app, Meshtastic radios or club plans? Email hello@overcastly.com or send a message and we will reply by email.',
  ],
  '/privacy': [
    'Privacy Policy | Overcastly',
    'Free hunters have no account. Your location is shared only with your party or club while you are checked in, and there is no live location history.',
  ],
  '/terms': [
    'Terms of Use | Overcastly',
    'The terms for using Overcastly: not an emergency service, free for hunting parties, and what a club subscription covers.',
  ],
};

describe('headings and meta (launch order S3)', () => {
  it('gives every page the exact title and description the launch lead set', () => {
    const meta = Object.fromEntries(ROUTES.map((r) => [r.path, [r.title, r.description]]));
    expect(meta).toEqual(LAUNCH_META);
    for (const [title, description] of Object.values(meta)) {
      expect(title!.length).toBeLessThanOrEqual(60);
      expect(description!.length).toBeLessThanOrEqual(155);
    }
  });
});
