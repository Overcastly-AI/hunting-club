// The forms as the prerender draws them, for the form tests: a page loaded with its forms pointed at
// the test endpoint, a stand-in fetch, and the parts of a form the tests fill in and read.
import {
  FORM_DONE_ATTR,
  FORM_ENDPOINT_ATTR,
  FORM_STATUS_ATTR,
  type FormFetch,
} from '../forms/forms';
import { renderPage } from '../render';
import { type SitePath } from '../routes';
import { assets, ENDPOINT } from './fixtures';

/** Loads a prerendered page, with the forms pointed at ENDPOINT. */
export function load(path: SitePath) {
  document.documentElement.innerHTML = renderPage(path, assets).replace(
    /^<!doctype html><html[^>]*>|<\/html>$/g,
    '',
  );
  for (const form of document.querySelectorAll('form')) {
    form.setAttribute(FORM_ENDPOINT_ATTR, ENDPOINT);
  }
}

/** A stand-in fetch answering `status` and `body`, recording each request. */
export function fakeFetch(status = 200, body: unknown = { ok: true }) {
  const sent: { url: string; body: unknown }[] = [];
  const fetch: FormFetch = async (url, init) => {
    sent.push({ url, body: JSON.parse(init.body) as unknown });
    return { status, text: async () => JSON.stringify(body) };
  };
  return { fetch, sent };
}

export const form = (selector: string) => document.querySelector<HTMLFormElement>(selector)!;

export const field = <T extends HTMLElement = HTMLInputElement>(f: HTMLFormElement, name: string) =>
  f.querySelector<T>(`[name="${name}"]`)!;

export const fill = (f: HTMLFormElement, name: string, value: string) => {
  field(f, name).value = value;
};

export const tick = (f: HTMLFormElement, name: string, value?: string) => {
  const selector = value ? `[name="${name}"][value="${value}"]` : `[name="${name}"]`;
  f.querySelector<HTMLInputElement>(selector)!.checked = true;
};

export const problemOf = (f: HTMLFormElement, name: string) =>
  f.querySelector<HTMLElement>(`[data-error-for="${name}"]`)!;

export const statusOf = (f: HTMLFormElement) =>
  f.querySelector(`[${FORM_STATUS_ATTR}]`)!.textContent;

export const doneOf = (f: HTMLFormElement) => f.querySelector<HTMLElement>(`[${FORM_DONE_ATTR}]`)!;

/** The download page's full beta list form. */
export const full = () => form('main form[data-site-form="waitlist"]');
