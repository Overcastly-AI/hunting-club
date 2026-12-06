// The map footer's credit as a reader sees it, and what the shared builder says it should be.
import {
  creditLine,
  mapCredits,
  type CreditForm,
  type LayerChoices,
  type TileService,
} from '@huntclub/shared';
import { slot } from '../map/slots';

export type ShownCredit = { form: string | null; text: string };

/** The footer's credit under `root`: its form and its words, its lines joined (null: none). */
export function shownCredit(root: ParentNode = document): ShownCredit | null {
  const credit = root.querySelector(slot('credit'));
  if (!credit) return null;
  const lines = [...credit.querySelectorAll('tspan')].map((line) => line.textContent);
  return { form: credit.getAttribute('data-credit'), text: lines.join(' ') };
}

/** The credit the footer shows in a form for the layers and the pack under them. */
export const creditOf = (
  choices: LayerChoices | null,
  pack: Pick<TileService, 'credits'> | null,
  form: CreditForm,
): ShownCredit => ({ form, text: creditLine(mapCredits(choices, { pack }), form) });
