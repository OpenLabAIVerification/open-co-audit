import AxeBuilder from '@axe-core/playwright'
import { expect, type Locator, type Page, test as base } from '@playwright/test'

/** The game loop counts at most this much per frame, so a jump of this length draws once and loses no time. */
const FRAME_MS = 250
/** At 12 times speed a second is 48 simulated hours, so a frame is 12. */
const FRAMES_PER_DAY = 2

/** Plays the page the way a person does, on a clock the test holds: the same clicks always give the same game. */
export class Game {
  readonly page: Page
  readonly globe: Locator
  readonly floor: Locator
  readonly debrief: Locator

  constructor(page: Page) {
    this.page = page
    this.globe = page.getByRole('img', { name: /^Globe with/ })
    this.floor = page.getByRole('img', { name: /^Floor of the facility/ })
    this.debrief = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'What happened' }) })
  }

  async open(seed: number) {
    const { page } = this
    await page.addInitScript((value) => {
      crypto.getRandomValues = <T,>(array: T) => (array as Uint32Array).fill(value) as T
    }, seed)
    await page.clock.install({ time: 0 })
    await page.goto('/')
    await this.hold()
  }

  /** Starts an exercise from the briefing and pauses it in its first hour. */
  async begin(seat: 'Inspect' | 'Evade' | 'Observe', strategy: string) {
    const { page } = this
    await page.getByRole('radio', { name: new RegExp(`^${seat}`) }).check()
    await page.getByRole('combobox').selectOption({ label: strategy })
    await page.getByRole('button', { name: 'Begin the exercise' }).click()
    await page.getByRole('button', { name: 'Pause' }).click()
  }

  /** Runs at full speed for some days, or until the game stops itself. */
  async play(days: number) {
    const { page } = this
    const pause = page.getByRole('button', { name: 'Pause' })
    await page.getByRole('button', { name: '12×' }).click()
    for (let frame = 0; frame < days * FRAMES_PER_DAY; frame++) {
      await page.clock.fastForward(FRAME_MS)
      if (!(await pause.isVisible())) return
    }
    await pause.click()
  }

  /** Plays until the game stops itself. True at the debrief, false at a finding. */
  async playOn(): Promise<boolean> {
    if (!(await this.debrief.isVisible())) await this.play(120)
    return this.debrief.isVisible()
  }

  /** Below 820 px the panels take turns behind tabs. */
  async tab(name: 'Auditors' | 'Sites') {
    const tab = this.page.getByRole('navigation', { name: 'Panel' }).getByRole('button', { name })
    if (await tab.isVisible()) await tab.click()
  }

  async enter(place: string) {
    const { page } = this
    await this.tab('Sites')
    await page.getByRole('button', { name: new RegExp(`^${place}`) }).click()
    await page.getByRole('button', { name: 'Walk the floor' }).click()
    await this.arrive()
  }

  /** The floor loads on demand, and draws on the frame after. */
  async arrive() {
    await expect(async () => {
      await this.settle()
      await expect(this.floor).toBeVisible({ timeout: 100 })
    }).toPass()
    await this.settle()
  }

  /** Moves the focus the way a player without a mouse has to: one control at a time. */
  async reach(control: Locator, key: 'Tab' | 'Shift+Tab' = 'Tab') {
    for (let step = 0; step < 200; step++) {
      if (await control.evaluate((el) => el === document.activeElement)) return
      await this.page.keyboard.press(key)
    }
    await expect(control).toBeFocused()
  }

  /** Lets the page catch up with a click. A paused game does not move. */
  async settle() {
    await this.page.clock.fastForward(FRAME_MS)
  }

  /** Saves a picture and scans the page. Only for a paused game: the scan needs the clock to run. */
  async look(name: string) {
    const { page } = this
    await expect(page.getByRole('button', { name: 'Pause' })).toHaveCount(0)
    await page.screenshot({ path: base.info().outputPath(`${name}.png`) })
    await page.clock.resume()
    const { violations } = await new AxeBuilder({ page }).analyze()
    await this.hold()
    const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}\n  ${n.failureSummary}`))
    expect.soft(found, `accessibility of the ${name}`).toEqual([])
  }

  private async hold() {
    await this.page.clock.pauseAt((await this.page.evaluate(() => Date.now())) + 60_000)
  }
}

/** Every test fails on an error in the console, wherever it comes from. */
export const test = base.extend<{ game: Game }>({
  game: async ({ page }, use) => {
    const errors: string[] = []
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
    page.on('pageerror', (error) => errors.push(String(error)))
    await use(new Game(page))
    expect(errors, 'console errors').toEqual([])
  },
})
export { expect, type Locator }

/** Share of a drawing painted in one colour, read from the picture a player sees. A blank canvas gives none. */
export async function painted(drawing: Locator, colour: string): Promise<number> {
  const png = (await drawing.screenshot()).toString('base64')
  return drawing.page().evaluate(async ({ png, colour }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob())
    const context = new OffscreenCanvas(image.width, image.height).getContext('2d')!
    context.drawImage(image, 0, 0)
    const { data } = context.getImageData(0, 0, image.width, image.height)
    const wanted = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16))
    let count = 0
    for (let i = 0; i < data.length; i += 4) if (wanted.every((v, c) => Math.abs(data[i + c]! - v) < 24)) count++
    return count / (data.length / 4)
  }, { png, colour })
}
