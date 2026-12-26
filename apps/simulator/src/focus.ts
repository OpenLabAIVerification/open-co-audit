const PANELS = 'header, main, aside, footer, dialog'

/**
 * Keeps a keyboard player's place. A click can remove or disable the control that has the focus. The browser then
 * leaves the focus on the page itself, where a screen reader starts over. Here the nearest part of the same panel
 * that still holds something takes it, or the stage if the whole panel went.
 */
export function keepFocus(root: HTMLElement): void {
  let control: Element | null = null
  let around: HTMLElement[] = []
  root.addEventListener('focusin', (event) => {
    control = event.target as Element
    around = []
    for (let el = control.parentElement; el && el !== root; el = el.parentElement) around.push(el)
  })
  new MutationObserver(() => {
    if (!control || (control.isConnected && !control.matches(':disabled'))) return
    if (document.activeElement !== document.body && document.activeElement !== control) return
    control = null
    const near = around.find((el) => el.isConnected && el.hasChildNodes())
    const next = near?.closest(PANELS) ? near : root.querySelector('main')
    if (!next) return
    next.tabIndex = -1
    next.focus({ preventScroll: true })
  }).observe(root, { childList: true, subtree: true, attributeFilter: ['disabled'] })
}
