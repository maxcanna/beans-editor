/**
 * Class lists shared by the editor's forms and toolbars. Fields have 16 px text on touch devices: with less, Safari
 * on an iPhone zooms in on a field when it's tapped, and stays zoomed in.
 */
export const inputClass =
  'w-full rounded-lg border border-border bg-bg px-3 py-2 text-sm touch:text-base focus-visible:outline-2 focus-visible:outline-accent aria-[invalid=true]:border-danger';
export const labelClass = 'flex flex-col gap-1 text-sm font-medium';
export const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent';
export const primaryButtonClass = `${buttonClass} bg-accent text-accent-fg hover:bg-accent/90`;
export const searchClass =
  'w-full rounded-full border border-border bg-surface py-2 pr-4 pl-9 text-sm touch:text-base focus-visible:outline-2 focus-visible:outline-accent';
