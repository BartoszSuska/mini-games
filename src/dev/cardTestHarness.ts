// Dev-only animation test harness (loaded by main.tsx in `npm run dev`, never in builds).
//
// In the browser console on a game page:
//   await cardTest.runSolitaire()   // or cardTest.runSpider()
//   await cardTest.runSolitaire({ pointer: "touch" })   // drag like a finger on a phone
//   cardTest.lastReport             // per-step frame counts and every glitch found
//
// The probe records every card's on-screen position on every animation frame and flags:
//   jump              a card changed place between two frames without an animation (a teleport)
//   outside-board     a visible card drawn below or outside the board (e.g. flicker at the bottom)
//   overlay-unpinned  the drag overlay showing cards while not pinned to the pointer
//   duplicate         the same card visible twice at once
//   zero-size         a visible card with no size
//   leftover-style    animation styles still on a card after everything has settled
// Drags are simulated with real pointer events, frame by frame, so dnd-kit runs as for a mouse.

type Anomaly = { step: string; frame: number; kind: string; card: string; detail: string }
type StepReport = { step: string; frames: number; anomalies: Anomaly[] }

const SUITS = ["hearts", "diamonds", "clubs", "spades"] as const
const RANKS: Record<string, number> = { A: 1, J: 11, Q: 12, K: 13 }

const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function parseCard(id: string) {
    const match = /(hearts|diamonds|clubs|spades)-(A|\d\d|J|Q|K)/.exec(id)
    if (!match) return null
    const suit = match[1] as (typeof SUITS)[number]
    return { suit, rank: RANKS[match[2]] ?? Number(match[2]), red: suit === "hearts" || suit === "diamonds" }
}

function inner(element: HTMLElement): HTMLElement | null {
    return element.firstElementChild as HTMLElement | null
}

function isFaceUp(element: Element): boolean {
    return !!element.querySelector(".flippable-card__inner--face-up")
}

function isShown(element: HTMLElement): boolean {
    if (getComputedStyle(element).visibility === "hidden") return false
    const content = inner(element)
    return !content || getComputedStyle(content).opacity !== "0"
}

// True while an animation is moving the card: our slide or deal flight, or a CSS
// animation such as the invalid-move shake (its rotation changes the card's bounds).
function isAnimating(element: HTMLElement): boolean {
    const content = inner(element)
    if (element.getAnimations().some((animation) => animation.playState === "running")) {
        return true
    }
    return (
        (element.style.translate !== "" && element.style.translate !== "none") ||
        (!!content && (content.style.transform !== "" || content.style.transition !== ""))
    )
}

// ---------------------------------------------------------------- frame probe

class Probe {
    private running = false
    private generation = 0
    private frameCount = 0
    private anomalies: Anomaly[] = []
    private last = new WeakMap<HTMLElement, { id: string; x: number; y: number; shown: boolean; animating: boolean }>()
    private step = ""

    start(step: string) {
        this.step = step
        this.frameCount = 0
        this.anomalies = []
        this.last = new WeakMap()
        this.running = true
        // Each start gets its own loop; a loop from an earlier step stops on its own.
        const generation = ++this.generation
        const loop = () => {
            if (!this.running || generation !== this.generation) return
            this.sample()
            requestAnimationFrame(loop)
        }
        requestAnimationFrame(loop)
    }

    stop(): StepReport {
        this.running = false
        return { step: this.step, frames: this.frameCount, anomalies: this.anomalies }
    }

    flag(kind: string, card: string, detail: string) {
        this.report(kind, card, detail)
    }

    private report(kind: string, card: string, detail: string) {
        this.anomalies.push({ step: this.step, frame: this.frameCount, kind, card, detail })
    }

    private sample() {
        this.frameCount++
        const board = document.querySelector(".solitaire__board, .spider__board")
        if (!board) return
        const bounds = board.getBoundingClientRect()
        const bottomLimit = Math.max(bounds.bottom, innerHeight) + 2
        const seen = new Map<string, number>()

        for (const element of document.querySelectorAll<HTMLElement>("[data-card-id]")) {
            const id = element.dataset.cardId!
            const rect = element.getBoundingClientRect()
            const shown = isShown(element)
            const animating = isAnimating(element)
            const previous = this.last.get(element)

            if (shown) {
                seen.set(id, (seen.get(id) ?? 0) + 1)
                if (rect.width < 1 || rect.height < 1) {
                    this.report("zero-size", id, `${rect.width}x${rect.height}`)
                }
                if (rect.top > bottomLimit || rect.bottom < 0 || rect.left > innerWidth || rect.right < 0) {
                    this.report("outside-board", id, `at ${Math.round(rect.left)},${Math.round(rect.top)}`)
                }
                if (previous && previous.id === id && previous.shown && !previous.animating && !animating) {
                    const moved = Math.hypot(rect.left - previous.x, rect.top - previous.y)
                    if (moved > 2) {
                        this.report("jump", id, `moved ${Math.round(moved)}px in one frame without animating`)
                    }
                }
            }
            this.last.set(element, { id, x: rect.left, y: rect.top, shown, animating })
        }

        for (const [id, count] of seen) {
            if (count > 1) this.report("duplicate", id, `visible ${count} times`)
        }

        const overlay = document.querySelector<HTMLElement>("[data-dnd-overlay]")
        if (overlay) {
            for (const image of overlay.querySelectorAll<HTMLImageElement>("img")) {
                const rect = image.getBoundingClientRect()
                const visible = getComputedStyle(image).visibility !== "hidden" && rect.width > 0
                if (!visible) continue
                const id = image.dataset.overlayCardId ?? image.alt
                if (!overlay.hasAttribute("data-dnd-dragging")) {
                    this.report("overlay-unpinned", id, `drag image shown in page flow at ${Math.round(rect.left)},${Math.round(rect.top)}`)
                }
                if (rect.top > bottomLimit || rect.bottom < 0) {
                    this.report("outside-board", `overlay ${id}`, `at ${Math.round(rect.left)},${Math.round(rect.top)}`)
                }
            }
        }
    }
}

function leftoverStyles(step: string): Anomaly[] {
    const found: Anomaly[] = []
    for (const element of document.querySelectorAll<HTMLElement>("[data-card-id]")) {
        const style = element.style
        const content = inner(element)
        const left = [
            style.translate && `translate ${style.translate}`,
            style.zIndex && `z-index ${style.zIndex}`,
            style.pointerEvents && `pointer-events ${style.pointerEvents}`,
            content?.style.transform && `transform ${content.style.transform}`,
        ].filter(Boolean)
        if (left.length) {
            found.push({ step, frame: -1, kind: "leftover-style", card: element.dataset.cardId!, detail: left.join(", ") })
        }
    }
    return found
}

// ---------------------------------------------------------------- input simulation

function centerOf(target: Element | { x: number; y: number }) {
    if (!(target instanceof Element)) return target
    const rect = target.getBoundingClientRect()
    return { x: rect.left + rect.width / 2, y: rect.top + Math.min(rect.height / 2, 30) }
}

// "mouse" or "touch": runSolitaire/runSpider({ pointer: "touch" }) drags like a finger.
let pointerType: "mouse" | "touch" = "mouse"

function pointer(type: string, x: number, y: number, target: EventTarget) {
    target.dispatchEvent(new PointerEvent(type, {
        bubbles: true, cancelable: true, composed: true,
        pointerId: 1, pointerType, isPrimary: true,
        button: 0, buttons: type === "pointerup" ? 0 : 1,
        clientX: x, clientY: y,
    }))
}

async function drag(from: Element, to: Element | { x: number; y: number }, steps = 14) {
    const start = centerOf(from)
    const end = centerOf(to)
    const cardId = (from as HTMLElement).dataset.cardId
    const grab = from.getBoundingClientRect()
    // Where the card's top-left sits relative to the pointer while it is carried.
    const grabOffset = { x: start.x - grab.left, y: start.y - grab.top }
    pointer("pointerdown", start.x, start.y, from)
    await frame()
    for (let i = 1; i <= steps; i++) {
        const x = start.x + ((end.x - start.x) * i) / steps
        const y = start.y + ((end.y - start.y) * i) / steps
        pointer("pointermove", x, y, document.elementFromPoint(x, y) ?? document)
        await frame()
    }
    const overlayPinned = !!document.querySelector("[data-dnd-overlay][data-dnd-dragging]")
    // Where the player last saw the carried card: the slide after the drop must continue from there.
    const shownAt = document
        .querySelector<HTMLElement>(`[data-dnd-overlay] [data-overlay-card-id="${cardId}"]`)
        ?.getBoundingClientRect()
    pointer("pointerup", end.x, end.y, document.elementFromPoint(end.x, end.y) ?? document)

    // A dropped card must start its slide where it was let go (or stay home if the drag never began).
    // dnd-kit finishes the drop a frame or two after pointerup: wait until the card is shown again.
    let dropped: HTMLElement | null = null
    for (let i = 0; i < 10; i++) {
        await frame()
        dropped = cardId ? document.querySelector<HTMLElement>(`[data-card-id="${cardId}"]`) : null
        if (dropped && isShown(dropped)) break
    }
    if (dropped && isShown(dropped) && overlayPinned) {
        const rect = dropped.getBoundingClientRect()
        const expected = shownAt
            ? { x: shownAt.left, y: shownAt.top }
            : { x: end.x - grabOffset.x, y: end.y - grabOffset.y }
        const off = Math.hypot(rect.left - expected.x, rect.top - expected.y)
        if (off > Math.max(rect.width, rect.height)) {
            probe.flag("drop-start-far", cardId!, `slide starts ${Math.round(off)}px away from where the card was last shown`)
        }
    }
}

function click(element: Element) {
    ;(element as HTMLElement).click()
}

// ---------------------------------------------------------------- scenario runner

let report: StepReport[] = []
const probe = new Probe()

async function step(name: string, action: () => Promise<unknown> | unknown, settleMs = 700) {
    probe.start(name)
    await action()
    await wait(settleMs)
    const result = probe.stop()
    result.anomalies.push(...leftoverStyles(name))
    report.push(result)
}

function cardsIn(container: Element): HTMLElement[] {
    return [...container.querySelectorAll<HTMLElement>("[data-card-id]")]
}

// ---- Solitaire

function solitaireColumns() {
    return [...document.querySelectorAll<HTMLElement>(".solitaire__column")]
}

function solitaireFits(card: HTMLElement, column: HTMLElement): boolean {
    const moving = parseCard(card.dataset.cardId!)
    const top = cardsIn(column).at(-1)
    if (!moving) return false
    if (!top) return moving.rank === 13
    const target = parseCard(top.dataset.cardId!)
    return !!target && isFaceUp(top) && target.rank === moving.rank + 1 && target.red !== moving.red
}

function findSolitaireTableauMove() {
    const columns = solitaireColumns()
    for (const [from, column] of columns.entries()) {
        const cards = cardsIn(column)
        const firstUp = cards.findIndex(isFaceUp)
        if (firstUp === -1) continue
        for (let index = firstUp; index < cards.length; index++) {
            for (const [to, target] of columns.entries()) {
                if (to === from) continue
                // Moving a king from an otherwise empty column to another empty one is pointless.
                if (index === 0 && cardsIn(target).length === 0) continue
                if (solitaireFits(cards[index], target)) {
                    return { card: cards[index], target: cardsIn(target).at(-1) ?? target, stack: cards.length - index }
                }
            }
        }
    }
    return null
}

function solitaireStock() {
    return document.querySelector(".solitaire__stock-card") ?? document.querySelector(".solitaire__top-left button")
}

async function newSolitaireGame(difficulty: 0 | 1) {
    document.querySelector<HTMLElement>(".solitaire__new-game-button")?.click()
    await wait(50)
    document.querySelectorAll<HTMLElement>(".solitaire__difficulty-option")[difficulty]?.click()
}

type RunOptions = { pointer?: "mouse" | "touch" }

async function runSolitaire({ pointer = "mouse" }: RunOptions = {}): Promise<StepReport[]> {
    report = []
    pointerType = pointer
    await step("deal (easy)", () => newSolitaireGame(0), 2800)
    await step("draw 4 cards", async () => {
        for (let i = 0; i < 4; i++) { click(solitaireStock()!); await wait(320) }
    })
    await step("fast clicks on stock", async () => {
        for (let i = 0; i < 4; i++) { click(solitaireStock()!); await wait(60) }
    })
    const waste = () => document.querySelectorAll<HTMLElement>(".solitaire__waste-card")
    await step("drag waste card to nowhere (flies back)", () => drag(waste()[waste().length - 1], { x: innerWidth / 2, y: innerHeight - 40 }))
    await step("quick flick drags (1-2 pointer moves)", async () => {
        for (const steps of [1, 2, 1, 3]) {
            const card = waste()[waste().length - 1]
            if (!card) break
            await drag(card, { x: innerWidth / 2, y: innerHeight - 60 }, steps)
            await wait(350)
        }
    })
    await step("drag waste card onto a column it does not fit", () => {
        const card = waste()[waste().length - 1]
        const wrong = solitaireColumns().find((column) => !solitaireFits(card, column))
        return wrong ? drag(card, cardsIn(wrong).at(-1) ?? wrong) : undefined
    })

    // Play valid tableau moves (single cards and stacks) while there are any.
    for (let i = 0; i < 4; i++) {
        const move = findSolitaireTableauMove()
        if (!move) break
        await step(`valid drag: ${move.card.dataset.cardId} (${move.stack} card${move.stack > 1 ? "s" : ""})`, () => drag(move.card, move.target))
    }

    // Draw until something can be clicked up to a foundation, then click it.
    await step("click cards up to the foundations", async () => {
        for (let i = 0; i < 30; i++) {
            const before = document.querySelectorAll(".solitaire__foundation-drop-zone [data-card-id]").length
            const candidates = [...solitaireColumns().map((column) => cardsIn(column).at(-1)), [...waste()].at(-1)]
            for (const card of candidates) {
                if (card && parseCard(card.dataset.cardId!)?.rank === 1) { click(card); await wait(320) }
            }
            if (document.querySelectorAll(".solitaire__foundation-drop-zone [data-card-id]").length > before) break
            click(solitaireStock()!)
            await wait(120)
        }
    }, 900)

    await step("drag a foundation card to another foundation", async () => {
        const zones = [...document.querySelectorAll<HTMLElement>(".solitaire__foundation-drop-zone")]
        const from = zones.find((zone) => zone.querySelector("[data-card-id]"))
        const to = zones.find((zone) => !zone.querySelector("[data-card-id]"))
        if (from && to) await drag(from.querySelector("[data-card-id]")!, to)
    })

    await step("recycle and draw again", async () => {
        for (let i = 0; i < 40 && document.querySelector(".solitaire__stock-card"); i++) {
            click(solitaireStock()!); await wait(40)
        }
        await wait(300)
        click(solitaireStock()!) // recycle
        await wait(200)
        click(solitaireStock()!)
        await wait(320)
        click(solitaireStock()!)
    })

    await step("new game while cards are moving (hard)", async () => {
        click(solitaireStock()!)
        await newSolitaireGame(1)
    }, 2800)
    await step("draw 3 (hard)", async () => {
        for (let i = 0; i < 3; i++) { click(solitaireStock()!); await wait(320) }
    })

    return finish()
}

// ---- Spider

function spiderColumns() {
    return [...document.querySelectorAll<HTMLElement>(".spider__tableau-column")]
}

function spiderRunStart(cards: HTMLElement[]): number {
    let start = cards.length - 1
    while (start > 0 && isFaceUp(cards[start - 1])) {
        const upper = parseCard(cards[start - 1].dataset.cardId!)
        const lower = parseCard(cards[start].dataset.cardId!)
        if (!upper || !lower || upper.suit !== lower.suit || upper.rank !== lower.rank + 1) break
        start--
    }
    return start
}

function findSpiderMove() {
    const columns = spiderColumns()
    for (const [from, column] of columns.entries()) {
        const cards = cardsIn(column)
        if (!cards.length || !isFaceUp(cards.at(-1)!)) continue
        const index = spiderRunStart(cards)
        const moving = parseCard(cards[index].dataset.cardId!)!
        for (const [to, target] of columns.entries()) {
            if (to === from) continue
            const top = cardsIn(target).at(-1)
            if (top && parseCard(top.dataset.cardId!)?.rank === moving.rank + 1) {
                return { card: cards[index], target: top, stack: cards.length - index }
            }
        }
    }
    return null
}

async function newSpiderGame(difficulty: 0 | 1 | 2) {
    document.querySelector<HTMLElement>(".spider__new-game-button")?.click()
    await wait(50)
    document.querySelectorAll<HTMLElement>(".spider__difficulty-option")[difficulty]?.click()
}

async function runSpider({ pointer = "mouse" }: RunOptions = {}): Promise<StepReport[]> {
    report = []
    pointerType = pointer
    await step("deal (one suit)", () => newSpiderGame(0), 4200)
    for (let i = 0; i < 5; i++) {
        const move = findSpiderMove()
        if (!move) break
        await step(`valid drag: ${move.card.dataset.cardId} (${move.stack} card${move.stack > 1 ? "s" : ""})`, () => drag(move.card, move.target))
    }
    await step("drag a card to nowhere (flies back)", () => {
        const card = spiderColumns().map((column) => cardsIn(column).at(-1)).find((c) => c && isFaceUp(c))
        return card ? drag(card, { x: innerWidth / 2, y: innerHeight - 30 }) : undefined
    })
    await step("drag a card onto a column it does not fit", () => {
        const columns = spiderColumns()
        for (const column of columns) {
            const card = cardsIn(column).at(-1)
            if (!card || !isFaceUp(card)) continue
            const rank = parseCard(card.dataset.cardId!)!.rank
            const wrong = columns.find((target) => target !== column && cardsIn(target).length &&
                parseCard(cardsIn(target).at(-1)!.dataset.cardId!)!.rank !== rank + 1)
            if (wrong) return drag(card, cardsIn(wrong).at(-1)!)
        }
    })
    await step("quick flick drags (1-2 pointer moves)", async () => {
        for (const steps of [1, 2, 1, 3]) {
            const card = spiderColumns().map((column) => cardsIn(column).at(-1)).find((c) => c && isFaceUp(c))
            if (!card) break
            await drag(card, { x: innerWidth / 2, y: innerHeight - 40 }, steps)
            await wait(350)
        }
    })
    await step("deal a row from the stock", () => click(document.querySelector(".spider__stock")!), 1300)
    await step("fast clicks on stock", async () => {
        for (let i = 0; i < 2; i++) { click(document.querySelector(".spider__stock")!); await wait(80) }
    }, 1500)
    for (let i = 0; i < 3; i++) {
        const move = findSpiderMove()
        if (!move) break
        await step(`valid drag after deal: ${move.card.dataset.cardId} (${move.stack})`, () => drag(move.card, move.target))
    }
    await step("new game while cards are moving (four suits)", async () => {
        click(document.querySelector(".spider__stock")!)
        await wait(100)
        await newSpiderGame(2)
    }, 4200)
    return finish()
}

function finish(): StepReport[] {
    const total = report.reduce((sum, s) => sum + s.anomalies.length, 0)
    console.log(`cardTest: ${report.length} steps, ${total} glitches`)
    for (const s of report) {
        console.log(`  ${s.anomalies.length ? "✗" : "✓"} ${s.step} (${s.frames} frames)`)
        for (const a of s.anomalies.slice(0, 5)) console.log(`      ${a.kind} ${a.card}: ${a.detail} [frame ${a.frame}]`)
    }
    return report
}

const cardTest = {
    runSolitaire,
    runSpider,
    drag,
    probe,
    get lastReport() { return report },
    // Compact summary, handy for automated checks.
    summary() {
        return report.map((s) => ({
            step: s.step,
            frames: s.frames,
            glitches: s.anomalies.length,
            kinds: [...new Set(s.anomalies.map((a) => a.kind))],
            examples: s.anomalies.slice(0, 3).map((a) => `${a.kind} ${a.card}: ${a.detail}`),
        }))
    },
}

declare global {
    interface Window { cardTest: typeof cardTest }
}

window.cardTest = cardTest
