// @vitest-environment jsdom
// Every page's claims and accessibility: nothing the product cannot back, and no axe violations.
// Its markup: pageMarkup.test.ts.
import { axeViolations } from '@huntclub/ui/testing/axe';
import { allPages, textOf } from './pages';

describe.each(allPages)('$name', ({ html }) => {
  it('makes no claims the product cannot back', () => {
    const text = textOf(html);
    expect(text).not.toMatch(
      /shooting hours|first light|last light|night mode|SOS|★|stars?\b|rating|\breviews\b/i,
    );
    // No placeholder prices or unfinished copy, and no store badges before the listings.
    expect(text).not.toMatch(
      /\bTBD\b|\$TBD|App Store badge|Download on the App Store|Get it on Google Play/i,
    );
    expect(html).not.toMatch(/apps\.apple\.com|play\.google\.com|testflight\.apple\.com/);
    // No range numbers (distances): they depend on terrain and radio.
    expect(text).not.toMatch(/\d+(\.\d+)?\s?(mi|mile|miles|km|kilometers?)\b/i);
    // Location is never said to be shared only while checked in: an open Ask for a Hand shares it
    // too, with no check-in (the Privacy Policy), so "checked in" always goes on with "or ...".
    expect(text).not.toMatch(
      /\b(shared|seen)\b[^.]*?\bonly while (you are )?checked in\b(?! or )/i,
    );
  });

  it('has no axe violations in its markup', async () => {
    document.documentElement.innerHTML = html.replace(/^<!doctype html><html[^>]*>|<\/html>$/g, '');
    expect(await axeViolations(document.body)).toEqual([]);
  });
});
