/** How many dialogs on screen hold edits nobody has saved yet. Asked in event handlers, so it isn't reactive. */
let edited = 0;

/** Whether a form is open with edits that replacing the backup or reloading the page would throw away. */
export const hasOpenEdits = () => edited > 0;

/** Call while a form's component is set up: the form counts as edited while `dirty` is true and it's mounted. */
export function trackEdits(dirty: () => boolean) {
  $effect(() => {
    if (!dirty()) return;
    edited += 1;
    return () => {
      edited -= 1;
    };
  });
}
