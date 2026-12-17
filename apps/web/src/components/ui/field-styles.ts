export const FIELD_SURFACE =
  'rounded-md bg-ui-bg-field text-ui-fg-base shadow-borders-base transition-[background-color,box-shadow] duration-150 hover:bg-ui-bg-field-hover disabled:cursor-not-allowed disabled:opacity-50';

export const FIELD_FOCUS =
  'outline-none focus:shadow-borders-interactive-with-active data-focus:shadow-borders-interactive-with-active data-open:shadow-borders-interactive-with-active';

export const FIELD_CLASSES = `${FIELD_SURFACE} ${FIELD_FOCUS}`;

export const FIELD_LABEL = 'block text-sm font-medium text-ui-fg-base';

export const FLYOUT_PANEL = 'rounded-lg bg-ui-bg-base p-1 shadow-elevation-flyout focus:outline-none';

export const FLYOUT_MOTION = 'origin-top transition-[transform,opacity] duration-150 ease-out data-closed:scale-95 data-closed:opacity-0';

export const FLYOUT_OPTION =
  'flex cursor-pointer select-none items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ui-fg-base transition-colors data-focus:bg-ui-tag-neutral-bg data-disabled:cursor-not-allowed data-disabled:opacity-50';
