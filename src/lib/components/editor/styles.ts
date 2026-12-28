/**
 * Class lists shared by every screen, so the same kind of control looks alike wherever it is. The rules behind them
 * are in docs/ui.md: what you press is a pill, what you fill in has 8 px corners, and both are 40 px tall, or 44 px
 * on touch devices. The focus ring comes from app.css.
 */

/**
 * Fields have 16 px text on touch devices: with less, Safari on an iPhone zooms in on a field when it's tapped, and
 * stays zoomed in.
 */
const field =
  'w-full rounded-lg border border-field bg-surface px-3 text-sm font-normal placeholder:text-muted aria-[invalid=true]:border-danger touch:text-base';
export const inputClass = `${field} h-10 touch:h-11`;
export const textareaClass = `${field} min-h-20 py-2`;
/** Leaves room for the magnifier in front. */
export const searchClass = `${inputClass} pl-9`;
export const labelClass = 'flex flex-col gap-1.5 text-sm font-medium';
/** An error or a remark under a field. */
export const hintClass = 'text-xs font-normal';

const button =
  'inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium motion-safe:transition-colors touch:min-h-11';
/** The one main action of a screen or dialog. */
export const primaryButtonClass = `${button} border-transparent bg-accent text-accent-fg hover:bg-accent/90`;
export const secondaryButtonClass = `${button} border-border bg-surface hover:bg-border/40`;
export const ghostButtonClass = `${button} border-transparent hover:bg-border/40`;
/** Confirms something that can't be undone. */
export const dangerButtonClass = `${button} border-transparent bg-danger text-accent-fg hover:bg-danger/90`;
/** Leads to such a confirmation. */
export const dangerGhostButtonClass = `${button} border-transparent text-danger hover:bg-danger/10`;
/** Added to a button whose label is for screen readers only on phones, which makes it round. */
export const iconOnPhoneClass = 'max-sm:w-10 max-sm:px-0 max-sm:touch:w-11';
export const iconButtonClass =
  'inline-flex size-10 shrink-0 items-center justify-center rounded-full text-muted motion-safe:transition-colors hover:bg-border/50 hover:text-fg touch:size-11';

/** A row of on/off buttons in one outline, as tall as the buttons and fields beside it. */
export const segmentsClass =
  'inline-flex h-10 items-stretch rounded-full border border-border bg-surface p-0.5 touch:h-11';
/** One of them. Pressed is a tint and a ring, so it doesn't rest on a faint change of grey. */
export const segmentClass =
  'inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-medium text-muted inset-ring-accent motion-safe:transition-colors hover:bg-border/40 hover:text-fg aria-pressed:bg-accent/10 aria-pressed:text-accent aria-pressed:inset-ring';

/** A record in a list: press it to open it. */
export const recordCardClass =
  'flex h-full w-full flex-col gap-1 rounded-2xl border border-border bg-surface p-4 text-left shadow-sm motion-safe:transition-colors hover:border-accent/60';
export const emptyClass = 'rounded-2xl border border-dashed border-border p-8 text-center text-muted';

export const overlayClass = 'fixed inset-0 z-40 bg-black/40';
/** A bottom sheet on phones, a centred dialog on larger screens. */
export const sheetClass =
  'fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-2xl border border-border bg-surface shadow-xl sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[88dvh] sm:w-[min(40rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl';
export const sheetHeaderClass = 'flex items-center gap-3 border-b border-border py-3 pr-3 pl-5';
export const sheetBodyClass = 'flex flex-1 flex-col overflow-y-auto p-5';
export const sheetFooterClass =
  'flex items-center gap-2 border-t border-border px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-5 sm:py-4';
