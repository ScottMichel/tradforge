/** The four steps, in the order a translation goes through them, then the screens beside them. */
export const STEPS = ["project", "settings", "translate", "review", "history"] as const;

export type Step = (typeof STEPS)[number];

/** The screens that work on the open project. */
export const PROJECT_STEPS: readonly Step[] = ["settings", "translate", "review"];

function isStep(value: string): value is Step {
  return (STEPS as readonly string[]).includes(value);
}

/** The step named by the address (#settings), so that reloading the page keeps the screen. */
export function stepFromHash(hash: string): Step {
  const name = hash.replace(/^#/, "");
  return isStep(name) ? name : "project";
}
