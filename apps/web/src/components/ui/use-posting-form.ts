import { useRef, type FormEvent, type KeyboardEvent } from 'react';

const FIELD_SELECTOR = 'input:not([type=hidden]), select, textarea, button[aria-haspopup]';
const SKIPPED_TAGS = new Set(['TEXTAREA', 'BUTTON', 'A', 'SELECT']);
const SKIPPED_INPUT_TYPES = new Set(['button', 'submit', 'reset']);

interface FocusableLike {
  tagName: string;
  type?: string;
  disabled?: boolean;
  focus: () => void;
  getAttribute: (name: string) => string | null;
}

function isFocusableElement(value: unknown): value is FocusableLike {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return 'tagName' in value && typeof value.tagName === 'string'
    && 'focus' in value && typeof value.focus === 'function'
    && 'getAttribute' in value && typeof value.getAttribute === 'function';
}

function isEnterAdvanceTarget(target: FocusableLike): boolean {
  if (SKIPPED_TAGS.has(target.tagName)) {
    return false;
  }

  if (target.tagName === 'INPUT' && SKIPPED_INPUT_TYPES.has(target.type ?? '')) {
    return false;
  }

  return target.getAttribute('aria-expanded') !== 'true';
}

function focusNext(fields: FocusableLike[], current: FocusableLike): void {
  const enabled = fields.filter((f) => !f.disabled);
  const index = enabled.indexOf(current);
  const next = enabled[index + 1];

  if (index >= 0 && next) {
    next.focus();
  }
}

function requestPost(form: HTMLFormElement): void {
  const post = form.querySelector<HTMLButtonElement>('button[name="post"]');

  if (post && !post.disabled) {
    form.requestSubmit(post);
  }
}

function isTargetInsideOwnForm(form: HTMLFormElement, target: EventTarget | null): boolean {
  if (!target || typeof form.contains !== 'function' || !form.contains(target as Node)) {
    return false;
  }

  const candidate = target as { closest?: (selector: string) => Element | null; parentElement?: Element | null };
  const targetDialog = typeof candidate.closest === 'function'
    ? candidate.closest('[role="dialog"], [aria-modal="true"]')
    : (candidate.parentElement?.closest('[role="dialog"], [aria-modal="true"]') ?? null);
  const formDialog = typeof form.closest === 'function' ? form.closest('[role="dialog"], [aria-modal="true"]') : null;

  return targetDialog === formDialog;
}

function isImeEvent(event: KeyboardEvent<HTMLFormElement>): boolean {
  return Boolean(event.nativeEvent.isComposing || event.keyCode === 229 || event.nativeEvent.keyCode === 229);
}

function isUnresolvedComboboxTarget(target: EventTarget | null): boolean {
  const el = target as { getAttribute?: (name: string) => string | null; closest?: (sel: string) => Element | null } | null;

  if (!el || typeof el.getAttribute !== 'function') {
    return false;
  }

  if (el.getAttribute('aria-expanded') === 'true' || el.getAttribute('data-unresolved') === 'true') {
    return true;
  }

  if (el.getAttribute('role') === 'combobox' && Boolean(el.getAttribute('aria-activedescendant'))) {
    return true;
  }

  return Boolean(typeof el.closest === 'function' && el.closest('[role="listbox"], [role="option"]'));
}

export function handlePostingKeyDownCapture(event: KeyboardEvent<HTMLFormElement>): void {
  if (event.key !== 'Enter' || isImeEvent(event) || !(event.ctrlKey || event.metaKey)) {
    return;
  }

  if (!isTargetInsideOwnForm(event.currentTarget, event.target)) {
    return;
  }

  if (isUnresolvedComboboxTarget(event.target)) {
    event.preventDefault();
    event.stopPropagation();

    return;
  }

  event.preventDefault();
  event.stopPropagation();
  requestPost(event.currentTarget);
}

export function handlePostingKeyDown(event: KeyboardEvent<HTMLFormElement>): void {
  if (event.key !== 'Enter' || isImeEvent(event)) {
    return;
  }

  if (typeof event.currentTarget.contains === 'function' && !isTargetInsideOwnForm(event.currentTarget, event.target)) {
    return;
  }

  if (event.ctrlKey || event.metaKey) {
    event.preventDefault();

    if (!isUnresolvedComboboxTarget(event.target)) {
      requestPost(event.currentTarget);
    }

    return;
  }

  const target = event.target;

  if (!isFocusableElement(target) || !isEnterAdvanceTarget(target)) {
    return;
  }

  const fields = Array.from(event.currentTarget.querySelectorAll(FIELD_SELECTOR)).flatMap((el) => (isFocusableElement(el) ? [el] : []));

  event.preventDefault();
  focusNext(fields, target);
}

export function handlePostingSubmit(event: FormEvent<HTMLFormElement>, onPost: () => void): void {
  event.preventDefault();
  const submitter = (event.nativeEvent as SubmitEvent).submitter as { name?: string } | null;

  if (submitter?.name === 'post') {
    onPost();
  }
}

export function usePostingForm(onPost: () => unknown) {
  const inFlight = useRef(false);

  function postOnce(): void {
    if (inFlight.current) {
      return;
    }

    inFlight.current = true;
    void Promise.resolve()
      .then(onPost)
      .finally(() => {
        inFlight.current = false;
      });
  }

  return {
    formProps: {
      onSubmit: (event: FormEvent<HTMLFormElement>) => handlePostingSubmit(event, postOnce),
      onKeyDownCapture: handlePostingKeyDownCapture,
      onKeyDown: handlePostingKeyDown,
    },
    postButtonProps: { type: 'submit', name: 'post' } as const,
  };
}
