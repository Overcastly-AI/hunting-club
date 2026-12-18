// Content that is written but waits on the owner's approval before it may ship. Each flag is off
// until the owner approves the words; with a flag off the page renders none of that content (it is
// left out of the HTML, never hidden with CSS). Flip a flag only in the PR that carries the
// approved text.

export const CONTENT_FLAGS: { readonly aboutFounder: boolean } = {
  /** /about's founder block (launch order S6): off until the owner approves its text. */
  aboutFounder: false,
};
