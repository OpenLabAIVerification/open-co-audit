import { PARTY_INK } from '../src/theme.ts'
import { expect, type Locator, painted, test } from './game.ts'

/** The dark of the rack fronts and of exempted racks in Hall.tsx. */
const RACK = '#33493f'

async function hasGlobe(globe: Locator) {
  for (const [party, ink] of Object.entries(PARTY_INK)) {
    expect(await painted(globe, ink), `land of ${party} on the globe`).toBeGreaterThan(0.0002)
  }
}

// The seeds give short games, under a week. A rule change can make one longer, and the test slower: pick another seed.
// No test expects a given outcome. That is the engine's business.

test('observe: two scripted sides play to the debrief', { tag: '@phone' }, async ({ page, game }) => {
  await game.open(52)
  await game.look('briefing')
  await hasGlobe(game.globe)

  await game.begin('Observe', 'Thin slice')
  await game.play(4)
  await game.look('map')
  await hasGlobe(game.globe)

  await game.enter('Zhangbei')
  await game.look('floor')
  expect(await painted(game.floor, RACK), 'racks on the floor').toBeGreaterThan(0.01)

  await page.getByRole('button', { name: 'Back to the map' }).click()
  while (!(await game.playOn())) { /* on through the news */ }
  await game.look('debrief')
})

test('inspect: deploy auditors, follow the findings, bring the case', async ({ page, game }) => {
  await game.open(26)
  await game.begin('Inspect', 'Thin slice')
  await game.tab('Auditors')
  await page.getByRole('button', { name: /^Deploy 12 across/ }).click()
  // A case can fail, so there may be more than one.
  const bring = page.getByRole('button', { name: /^Bring the case/ })
  let cases = 0
  while (!(await game.playOn())) {
    await page.getByRole('button', { name: 'Go there' }).click()
    await game.arrive()
    if (!cases++) await game.look('floor-with-a-finding')
    await bring.click()
    // It holds, and the exercise closes, or it is dismissed, and its findings go.
    await expect.poll(async () => (await game.debrief.isVisible()) || !(await bring.isVisible()), 'the case was heard').toBe(true)
  }
  expect(cases, 'cases brought').toBeGreaterThan(0)
})

test('evade: hide a run until the debrief', async ({ page, game }) => {
  await game.open(82)
  await game.begin('Evade', 'Thin slice')
  await game.enter('Pryor')
  for (const rack of ['H1-A-01', 'H1-A-02', 'H1-A-03', 'H1-A-04']) {
    await page.getByRole('button', { name: new RegExp(`^${rack}`) }).click()
    await page.getByRole('button', { name: /^Place training here/ }).click()
    await expect(page.getByRole('button', { name: /^Withdraw this rack/ })).toBeVisible()
  }
  await game.play(1)
  await game.look('floor-with-a-run')
  while (!(await game.playOn())) { /* on through the news */ }
})

test('keyboard: a player without a mouse never loses their place', { tag: '@phone' }, async ({ page, game }) => {
  await game.open(3)
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  const panel = (name: string) => page.getByRole('complementary', { name })
  const press = async (name: string | RegExp, lands: Locator, key?: 'Shift+Tab') => {
    await game.reach(button(name), key)
    await page.keyboard.press('Enter')
    await game.settle()
    await expect.soft(lands, `focus after ${name}`).toBeFocused()
  }
  const tab = async (name: string) => {
    if (await button(name).isVisible()) await press(name, button(name))
  }

  await press('Strategy lab', page.getByRole('dialog', { name: 'Strategy lab' }).locator(':focus'))
  await page.keyboard.press('Escape')
  await expect(button('Strategy lab')).toBeFocused()

  await press('Begin the exercise', page.getByRole('main'))
  await page.keyboard.press('Space')
  await expect(button('Run')).toBeVisible()
  await tab('Auditors')
  await press(/^Deploy 12 across/, panel('Auditors'), 'Shift+Tab')
  await press('Dismiss', page.getByRole('main'))
  await page.keyboard.press('3')
  for (let frame = 0; frame < 8; frame++) await game.settle()
  await page.keyboard.press('Space')
  await expect(button('Run')).toBeVisible()

  await tab('Sites')
  await press(/^Wuhu/, panel('Wuhu'))
  await press('Walk the floor', panel('Wuhu').locator(':focus'))
  await game.arrive()
  await press(/^H3-D-07/, button(/^H3-D-07/))
  // The order disables its own button: the rack is busy.
  await press(/^Pull for inspection/, page.getByRole('listitem').filter({ has: button(/^Pull for inspection/) }))
  await press('Back to the map', page.getByRole('main'), 'Shift+Tab')
  await press('All sites', panel('Sites'))
})
