import {
  ContactMessageSchema,
  fieldProblems,
  FORM_SOURCE_FIELD,
  FORM_SOURCES,
  HONEYPOT_FIELD,
  RADIO_ANSWERS,
  SITE_FORM_COPY,
  SITE_FORM_LIMITS,
  SITE_FORM_PROBLEMS,
  SITE_FORM_SCHEMAS,
  WAITLIST_ROLES,
  WAITLIST_STATES,
  WaitlistSignupSchema,
} from '../siteForms';
import { SITE_PAGE_PATHS } from '../../app';
import { US_STATES } from '../../usStates';

const problemsOf = (result: ReturnType<typeof WaitlistSignupSchema.safeParse>) =>
  result.success ? {} : fieldProblems(result.error);

describe('beta list sign-up schema', () => {
  it('needs only an email and the ticked box (the footer form)', () => {
    expect(WaitlistSignupSchema.safeParse({ email: 'a@b.co', consent: true }).success).toBe(true);
  });

  it('stores the address trimmed and in lower case, so a repeat is the same entry', () => {
    const parsed = WaitlistSignupSchema.parse({ email: '  Jo.Hunter@Example.COM ', consent: true });
    expect(parsed.email).toBe('jo.hunter@example.com');
  });

  it('takes the download form questions, each from its own choices', () => {
    const parsed = WaitlistSignupSchema.parse({
      email: 'a@b.co',
      role: 'club_admin',
      radio: 'not_yet',
      state: 'GA',
      consent: true,
    });
    expect(parsed).toMatchObject({ role: 'club_admin', radio: 'not_yet', state: 'GA' });
    expect(Object.keys(WAITLIST_ROLES)).toEqual(['hunter', 'club_admin', 'both']);
    expect(Object.values(RADIO_ANSWERS)).toEqual(['Yes', 'Not yet — help me pick one', 'No']);
    expect(WAITLIST_STATES).toBe(US_STATES);
  });
});

describe('beta list sign-up schema', () => {
  it('refuses a missing or unticked box, a bad address and an unknown answer, in its own words', () => {
    const problems = problemsOf(
      WaitlistSignupSchema.safeParse({
        email: 'not an address',
        role: 'ranger',
        radio: 'maybe',
        state: 'XX',
        consent: false,
      }),
    );
    expect(problems).toEqual({
      email: SITE_FORM_PROBLEMS.email,
      role: SITE_FORM_PROBLEMS.choice,
      radio: SITE_FORM_PROBLEMS.choice,
      state: SITE_FORM_PROBLEMS.choice,
      consent: SITE_FORM_PROBLEMS.consent,
    });
    expect(problemsOf(WaitlistSignupSchema.safeParse({ email: 'a@b.co' }))).toEqual({
      consent: SITE_FORM_PROBLEMS.consent,
    });
    expect(problemsOf(WaitlistSignupSchema.safeParse({}))).toEqual({
      email: SITE_FORM_PROBLEMS.email,
      consent: SITE_FORM_PROBLEMS.consent,
    });
  });

  it('refuses an address over the length limit and never echoes what was typed', () => {
    const email = `${'a'.repeat(SITE_FORM_LIMITS.emailMax)}@b.co`;
    const problems = problemsOf(WaitlistSignupSchema.safeParse({ email, consent: true }));
    expect(problems).toEqual({ email: SITE_FORM_PROBLEMS.email });
    expect(Object.values(SITE_FORM_PROBLEMS).join(' ')).not.toContain('aaaa');
  });

  it('drops fields it does not know', () => {
    const parsed = WaitlistSignupSchema.parse({ email: 'a@b.co', consent: true, admin: true });
    expect(parsed).not.toHaveProperty('admin');
  });
});

describe('beta list sign-up schema', () => {
  it('keeps the honeypot field optional and bounded', () => {
    expect(
      WaitlistSignupSchema.safeParse({ email: 'a@b.co', consent: true, [HONEYPOT_FIELD]: 'x' })
        .success,
    ).toBe(true);
    const long = 'x'.repeat(SITE_FORM_LIMITS.honeypotMax + 1);
    expect(
      problemsOf(
        WaitlistSignupSchema.safeParse({ email: 'a@b.co', consent: true, [HONEYPOT_FIELD]: long }),
      ),
    ).toEqual({ [HONEYPOT_FIELD]: SITE_FORM_PROBLEMS.unexpected });
  });
});

/** The pages with a beta list form of their own, in order (launch orders S9, S5 and S6). */
const SOURCE_PAGES = ['home', 'clubs', 'features', 'pricing', 'download', 'radios', 'about'];

describe('the page a beta list form was sent from (launch order S9)', () => {
  it('is one of seven site pages, named once', () => {
    expect(FORM_SOURCES).toEqual(SOURCE_PAGES);
    for (const source of FORM_SOURCES) expect(SITE_PAGE_PATHS).toHaveProperty(source);
  });

  it('is optional, and each page is taken as sent', () => {
    expect(WaitlistSignupSchema.parse({ email: 'a@b.co', consent: true })).not.toHaveProperty(
      FORM_SOURCE_FIELD,
    );
    for (const source of FORM_SOURCES) {
      const parsed = WaitlistSignupSchema.parse({
        email: 'a@b.co',
        consent: true,
        [FORM_SOURCE_FIELD]: source,
      });
      expect(parsed[FORM_SOURCE_FIELD]).toBe(source);
    }
  });

  it('refuses any other page, or a full address, in the choice words', () => {
    for (const source of ['faq', 'contact', '/features', 'Features', 'https://example.com/', 1]) {
      expect(
        problemsOf(
          WaitlistSignupSchema.safeParse({
            email: 'a@b.co',
            consent: true,
            [FORM_SOURCE_FIELD]: source,
          }),
        ),
      ).toEqual({ [FORM_SOURCE_FIELD]: SITE_FORM_PROBLEMS.choice });
    }
  });

  it('is not a contact form field', () => {
    const parsed = ContactMessageSchema.parse({
      name: 'Sam',
      email: 'sam@example.com',
      message: 'Hi',
      [FORM_SOURCE_FIELD]: 'home',
    });
    expect(parsed).not.toHaveProperty(FORM_SOURCE_FIELD);
  });
});

describe('contact message schema', () => {
  const ok = { name: ' Sam ', email: 'Sam@Example.com', message: ' When is the beta? ' };

  it('stores name, address and message trimmed', () => {
    expect(ContactMessageSchema.parse(ok)).toEqual({
      name: 'Sam',
      email: 'sam@example.com',
      message: 'When is the beta?',
    });
  });

  it('refuses blank or over-long fields in its own words', () => {
    const result = ContactMessageSchema.safeParse({
      name: '   ',
      email: '',
      message: 'x'.repeat(SITE_FORM_LIMITS.messageMax + 1),
    });
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(fieldProblems(result.error)).toEqual({
      name: SITE_FORM_PROBLEMS.name,
      email: SITE_FORM_PROBLEMS.email,
      message: SITE_FORM_PROBLEMS.message,
    });
  });

  it('is one of the two form schemas, by kind', () => {
    expect(SITE_FORM_SCHEMAS).toEqual({
      waitlist: WaitlistSignupSchema,
      contact: ContactMessageSchema,
    });
  });
});

it('says the sign-up success in the launch order words', () => {
  expect(SITE_FORM_COPY.waitlistDone).toBe(
    "You're on the list. We'll email you when the beta opens and when the app is in the App Store.",
  );
  expect(SITE_FORM_COPY.consent).toBe('Email me about the launch and beta');
});
