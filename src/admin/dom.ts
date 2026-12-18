export type Child = Node | string | null | undefined | false;

export interface ElementOptions {
  className?: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  dataset?: Record<string, string>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tagName: K,
  options: ElementOptions = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tagName);

  if (options.className) {
    node.className = options.className;
  }

  if (options.text !== undefined) {
    node.textContent = options.text;
  }

  if (options.attrs) {
    for (const [name, value] of Object.entries(options.attrs)) {
      if (value === undefined || value === null || value === false) {
        continue;
      }

      node.setAttribute(name, value === true ? '' : String(value));
    }
  }

  if (options.dataset) {
    for (const [name, value] of Object.entries(options.dataset)) {
      node.dataset[name] = value;
    }
  }

  appendChildren(node, children);
  return node;
}

export function appendChildren(parent: Node, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) {
      continue;
    }

    parent.appendChild(
      typeof child === 'string' ? document.createTextNode(child) : child,
    );
  }
}

let idCounter = 0;

export function nextId(prefix = 'admin'): string {
  idCounter += 1;
  return `${prefix}-${idCounter}`;
}

export function field(
  labelText: string,
  control: HTMLElement,
  options: {
    hint?: string;
    wide?: boolean;
    optional?: boolean;
  } = {},
): HTMLLabelElement {
  const label = el(
    'label',
    { className: `adm-field${options.wide ? ' adm-field--wide' : ''}` },
    el(
      'span',
      { className: 'adm-field__label' },
      labelText,
      options.optional ? el('small', { text: '可选' }) : null,
    ),
    control,
    options.hint ? el('span', { className: 'adm-field__hint', text: options.hint }) : null,
  );

  return label;
}

export function checkField(
  labelText: string,
  control: HTMLInputElement,
  hint?: string,
): HTMLLabelElement {
  return el(
    'label',
    { className: 'adm-check' },
    control,
    el(
      'span',
      {},
      el('strong', { text: labelText }),
      hint ? el('small', { text: hint }) : null,
    ),
  );
}

export function textInput(
  value: string,
  options: {
    type?: string;
    placeholder?: string;
    name?: string;
    autocomplete?: string;
    min?: string;
    max?: string;
    step?: string;
    readonly?: boolean;
    required?: boolean;
    inputMode?: string;
  } = {},
): HTMLInputElement {
  const input = el('input', {
    className: 'adm-input',
    attrs: {
      type: options.type ?? 'text',
      placeholder: options.placeholder,
      name: options.name,
      autocomplete: options.autocomplete ?? 'off',
      autocapitalize: 'off',
      spellcheck: 'false',
      min: options.min,
      max: options.max,
      step: options.step,
      readonly: options.readonly,
      required: options.required,
      inputmode: options.inputMode,
    },
  });
  input.value = value;
  return input;
}

export function textArea(
  value: string,
  options: {
    rows?: number;
    placeholder?: string;
    spellcheck?: boolean;
    className?: string;
  } = {},
): HTMLTextAreaElement {
  const input = el('textarea', {
    className: `adm-input adm-textarea${options.className ? ` ${options.className}` : ''}`,
    attrs: {
      rows: options.rows ?? 4,
      placeholder: options.placeholder,
      spellcheck: options.spellcheck ?? false,
    },
  });
  input.value = value;
  return input;
}

export function selectInput(
  value: string,
  choices: Array<{ value: string; label: string }>,
): HTMLSelectElement {
  const select = el('select', { className: 'adm-input adm-select' });

  for (const choice of choices) {
    const option = el('option', {
      text: choice.label,
      attrs: { value: choice.value },
    });
    option.selected = choice.value === value;
    select.appendChild(option);
  }

  return select;
}

export function actionButton(
  label: string,
  style: 'primary' | 'secondary' | 'ghost' | 'danger' = 'secondary',
  options: {
    type?: 'button' | 'submit';
    small?: boolean;
    title?: string;
    icon?: string;
  } = {},
): HTMLButtonElement {
  return el(
    'button',
    {
      className: `adm-btn adm-btn--${style}${options.small ? ' adm-btn--small' : ''}`,
      attrs: {
        type: options.type ?? 'button',
        title: options.title,
      },
    },
    options.icon ? el('span', { className: 'adm-btn__icon', text: options.icon, attrs: { 'aria-hidden': 'true' } }) : null,
    el('span', { text: label }),
  );
}

export function card(
  title: string,
  description: string,
  children: Child[],
  options: { className?: string; eyebrow?: string } = {},
): HTMLElement {
  return el(
    'section',
    { className: `adm-card${options.className ? ` ${options.className}` : ''}` },
    el(
      'header',
      { className: 'adm-card__header' },
      options.eyebrow ? el('p', { className: 'adm-card__eyebrow', text: options.eyebrow }) : null,
      el('h2', { text: title }),
      description ? el('p', { className: 'adm-card__description', text: description }) : null,
    ),
    el('div', { className: 'adm-card__body' }, ...children),
  );
}
