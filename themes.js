/* Four Stitch themes. Execute synchronously in <head> before painting the app. */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AcademyTheme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  const storageKey = 'qicheng.theme.v1';
  const choices = Object.freeze([
    Object.freeze({id:'light', label:'精修浅色', shortLabel:'浅色', description:'清爽留白，柔和紫色强调', color:'#FAFAFB', accent:'#6D28D9', scheme:'light'}),
    Object.freeze({id:'dark', label:'夜间', shortLabel:'夜间', description:'深色画布，浅紫色强调', color:'#09090B', accent:'#C4B5FD', scheme:'dark'}),
    Object.freeze({id:'mint', label:'薄荷嫩绿', shortLabel:'薄荷', description:'嫩绿渐变，安静自然', color:'#C8E6C9', accent:'#1B5E20', scheme:'light'}),
    Object.freeze({id:'lavender', label:'淡紫波浪', shortLabel:'淡紫', description:'淡紫渐变，轻盈柔和', color:'#EEDCF0', accent:'#93268F', scheme:'light'})
  ]);
  const valid = value => typeof value === 'string' && choices.some(choice => choice.id === value);
  const storedTheme = value => value === 'night-indigo' ? 'dark' : valid(value) ? value : 'light';
  let current = 'light';
  try { current = storedTheme(root.localStorage?.getItem(storageKey)); } catch {}
  const selected = () => choices.find(choice => choice.id === current);
  const escape = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const paletteIcon = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M12 3a9 9 0 1 0 0 18h1a2 2 0 0 0 1.5-3.3 1.5 1.5 0 0 1 1.1-2.5h1.8A3.6 3.6 0 0 0 21 11.6 9 9 0 0 0 12 3Z"/><circle cx="7.5" cy="10" r=".9" fill="currentColor"/><circle cx="11" cy="6.8" r=".9" fill="currentColor"/><circle cx="15.6" cy="7.5" r=".9" fill="currentColor"/><circle cx="6.8" cy="14.3" r=".9" fill="currentColor"/></svg>';
  const checkIcon = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m5 12 4 4L19 6"/></svg>';
  function updateMeta(name, value) {
    const document = root.document;
    if (!document?.head) return;
    let node = document.querySelector('meta[name="' + name + '"]');
    if (!node) { node = document.createElement('meta'); node.setAttribute('name', name); document.head.appendChild(node); }
    node.setAttribute('content', value);
  }
  function synchronizeControls() {
    const document = root.document;
    if (!document?.querySelectorAll) return;
    for (const button of document.querySelectorAll('[data-theme-choice]')) {
      const active = button.getAttribute('data-theme-choice') === current;
      button.setAttribute('aria-checked', String(active));
      button.classList.toggle('is-selected', active);
    }
    for (const label of document.querySelectorAll('[data-theme-label]')) label.textContent = selected().shortLabel;
  }
  function apply() {
    const document = root.document;
    if (!document?.documentElement) return;
    const element = document.documentElement;
    element.setAttribute('data-theme', current);
    element.classList.toggle('dark', current === 'dark');
    // Older prototype classes are not independent themes and must not override
    // the explicit selected palette.
    element.classList.remove('theme-green');
    element.style.colorScheme = selected().scheme;
    updateMeta('theme-color', selected().color);
    updateMeta('color-scheme', selected().scheme);
    synchronizeControls();
  }
  function set(value, options) {
    if (!valid(value)) return false;
    const changed = current !== value;
    current = value;
    if (!options || options.persist !== false) {
      try { root.localStorage?.setItem(storageKey, current); } catch {}
    }
    apply();
    if (changed && root.document?.dispatchEvent && typeof root.CustomEvent === 'function') {
      root.document.dispatchEvent(new root.CustomEvent('academy:theme-change', {detail:{theme:current}}));
    }
    return current;
  }
  function optionMarkup(choice, cards) {
    const active = choice.id === current;
    return '<button type="button" role="' + (cards ? 'radio' : 'menuitemradio') + '" data-theme-choice="' + choice.id + '" aria-checked="' + active + '" class="academy-theme-option' + (cards ? ' academy-theme-card' : '') + (active ? ' is-selected' : '') + '"><span class="academy-theme-swatch academy-theme-swatch-' + choice.id + '" aria-hidden="true"><i></i><b></b></span><span class="academy-theme-option-copy"><strong>' + choice.label + '</strong>' + (cards ? '<span>' + choice.description + '</span>' : '') + '</span><span class="academy-theme-check">' + checkIcon + '</span></button>';
  }
  function selectorMarkup(options) {
    const cards = options?.variant === 'cards';
    if (cards) return '<div class="academy-theme-cards" role="radiogroup" aria-label="选择界面主题">' + choices.map(choice => optionMarkup(choice, true)).join('') + '</div>';
    return '<div class="academy-theme-selector" data-theme-selector><button type="button" class="academy-theme-trigger" data-theme-menu aria-haspopup="menu" aria-expanded="false" aria-label="选择界面主题">' + paletteIcon + '<span data-theme-label>' + escape(selected().shortLabel) + '</span><svg aria-hidden="true" width="11" height="11" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m5 7 5 5 5-5"/></svg></button><div class="academy-theme-menu" role="menu" aria-label="界面主题" hidden>' + choices.map(choice => optionMarkup(choice, false)).join('') + '</div></div>';
  }
  function closeMenus(except) {
    const document = root.document;
    if (!document?.querySelectorAll) return;
    for (const selector of document.querySelectorAll('[data-theme-selector]')) {
      if (selector === except) continue;
      const menu = selector.querySelector('.academy-theme-menu');
      if (menu) menu.hidden = true;
      selector.querySelector('[data-theme-menu]')?.setAttribute('aria-expanded', 'false');
    }
  }
  const document = root.document;
  apply();
  if (document?.addEventListener) {
    document.addEventListener('click', function (event) {
      const element = event.target?.closest ? event.target : event.target?.parentElement;
      const choice = element?.closest?.('[data-theme-choice]');
      if (choice) {
        if (set(choice.getAttribute('data-theme-choice')) === false) return;
        const selector = choice.closest('[data-theme-selector]');
        closeMenus();
        selector?.querySelector('[data-theme-menu]')?.focus();
        return;
      }
      const trigger = element?.closest?.('[data-theme-menu]');
      if (trigger) {
        const selector = trigger.closest('[data-theme-selector]');
        const menu = selector?.querySelector('.academy-theme-menu');
        if (!menu) return;
        const open = menu.hidden;
        closeMenus(selector);
        menu.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
        if (open) menu.querySelector('[aria-checked="true"]')?.focus();
      } else if (!element?.closest?.('[data-theme-selector]')) closeMenus();
    });
    document.addEventListener('keydown', function (event) {
      const element = event.target;
      const menu = element?.closest?.('.academy-theme-menu');
      if (event.key === 'Escape') {
        const trigger = menu?.closest('[data-theme-selector]')?.querySelector('[data-theme-menu]');
        closeMenus();
        trigger?.focus();
      } else if (menu && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        const buttons = [...menu.querySelectorAll('[data-theme-choice]')];
        const index = buttons.indexOf(element);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + buttons.length) % buttons.length;
        event.preventDefault(); buttons[next]?.focus();
      }
    });
    document.addEventListener('DOMContentLoaded', apply, {once:true});
  }
  root.addEventListener?.('storage', function (event) {
    if (event.key === storageKey || event.key === null) set(storedTheme(event.newValue), {persist:false});
  });
  return Object.freeze({storageKey, choices, get:() => current, set, selectorMarkup});
});
