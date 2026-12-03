// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Codyxander

/**
 * Wires the tabbed game menu declared in index.html (`#menu-parent`): a
 * WAI-ARIA tabs pattern with automatic activation and roving tabindex.
 *
 * - Click, or Arrow Left/Right (wrapping), Home and End, activate a tab.
 * - Only the selected tab is in the Tab order (`tabindex="0"`); the others are
 *   reachable with the arrow keys (`tabindex="-1"`).
 * - Panels are shown/hidden with the `hidden` attribute, and the selected tab
 *   gets the `menu-tab-active` class used by the stylesheet.
 *
 * A `menutabchange` event (`detail.menu` = the tab's `data-menu`) is dispatched
 * on the tablist so game code can react to a tab change.
 */

const ACTIVE_CLASS = 'menu-tab-active';

function getPanel(tab: HTMLElement): HTMLElement | null {
  const panelId = tab.getAttribute('aria-controls');
  return panelId ? document.getElementById(panelId) : null;
}

/**
 * Initializes every tablist found inside the game menu. Safe to call when the
 * menu markup is absent.
 */
export function initMenuTabs(): void {
  document
    .querySelectorAll<HTMLElement>('#menu-parent [role="tablist"]')
    .forEach(setupTablist);
}

function setupTablist(tablist: HTMLElement): void {
  const tabs = Array.from(tablist.querySelectorAll<HTMLElement>('[role="tab"]'));
  if (tabs.length === 0) return;

  function activate(selected: HTMLElement, { focus = false }: { focus?: boolean } = {}): void {
    tabs.forEach((tab) => {
      const isSelected = tab === selected;
      tab.setAttribute('aria-selected', String(isSelected));
      tab.tabIndex = isSelected ? 0 : -1;
      tab.classList.toggle(ACTIVE_CLASS, isSelected);
      const panel = getPanel(tab);
      if (panel) panel.hidden = !isSelected;
    });
    if (focus) selected.focus();
    tablist.dispatchEvent(
      new CustomEvent('menutabchange', {
        detail: { menu: selected.dataset.menu },
      })
    );
  }

  tablist.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const tab = target?.closest<HTMLElement>('[role="tab"]');
    if (tab && tabs.includes(tab)) activate(tab);
  });

  tablist.addEventListener('keydown', (event) => {
    const active = document.activeElement;
    const current = active instanceof HTMLElement ? tabs.indexOf(active) : -1;
    if (current === -1) return;

    let next: number;
    switch (event.key) {
      case 'ArrowRight':
        next = (current + 1) % tabs.length;
        break;
      case 'ArrowLeft':
        next = (current - 1 + tabs.length) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }

    const nextTab = tabs.at(next);
    if (!nextTab) return;
    event.preventDefault();
    activate(nextTab, { focus: true });
  });

  const initial = tabs.find((tab) => tab.getAttribute('aria-selected') === 'true') ?? tabs[0];
  if (initial) activate(initial);
}
