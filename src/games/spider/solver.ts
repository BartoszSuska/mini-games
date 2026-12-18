// Spider solver used offline (scripts/generate-deals.mjs) to find winnable deals.
// It sees every card, including face-down ones and the stock, and searches for any winning line.
// It plays by the same rules as game.ts. It skips some legal moves that never gain anything,
// which only makes it stricter. A deal it solves is winnable; a deal it gives up on is not used.

import type { Card, Suit } from "@/games/common/typesUtils"
import type { SpiderGameState } from "./types"

export type SpiderAction =
    | { type: "deal" }
    | { type: "move"; from: number; index: number; to: number }

export type SolveResult =
    | { solved: true; actions: SpiderAction[]; nodes: number }
    | { solved: false; nodes: number }

const SUITS: Suit[] = ["hearts", "diamonds", "clubs", "spades"]
const COLUMN_COUNT = 10

const suitOf = (card: number) => Math.floor(card / 13)
const rankOf = (card: number) => (card % 13) + 1

type Column = { cards: number[]; down: number }

type State = {
    columns: Column[]
    stock: number[]   // drawn from the end, like game.ts
    completed: number
}

function toCardNumber(card: Card): number {
    return SUITS.indexOf(card.suit) * 13 + card.rank - 1
}

function fromGameState(gameState: SpiderGameState): State {
    return {
        columns: gameState.tableau.map((column) => ({
            cards: column.map(toCardNumber),
            down: column.filter((card) => !card.faceUp).length,
        })),
        stock: gameState.stock.map(toCardNumber),
        completed: gameState.completedSequences.length,
    }
}

function cloneState(state: State): State {
    return {
        columns: state.columns.map((column) => ({ cards: [...column.cards], down: column.down })),
        stock: state.stock,   // never mutated in place
        completed: state.completed,
    }
}

function revealTop(column: Column) {
    if (column.cards.length === 0) {
        column.down = 0
    } else if (column.down >= column.cards.length) {
        column.down = column.cards.length - 1
    }
}

// Index where the face-up, same-suit, descending run at the bottom of the column starts.
function runStart(column: Column): number {
    const cards = column.cards
    let start = cards.length - 1
    while (
        start - 1 >= column.down &&
        suitOf(cards[start - 1]) === suitOf(cards[start]) &&
        rankOf(cards[start - 1]) === rankOf(cards[start]) + 1
    ) {
        start--
    }
    return start
}

function removeCompleted(state: State, columnIndex: number) {
    const column = state.columns[columnIndex]
    const length = column.cards.length
    if (length < 13 || length - 13 < column.down) {
        return
    }
    const sequence = column.cards.slice(-13)
    const suit = suitOf(sequence[0])
    for (let i = 0; i < 13; i++) {
        if (suitOf(sequence[i]) !== suit || rankOf(sequence[i]) !== 13 - i) {
            return
        }
    }
    column.cards.splice(length - 13)
    revealTop(column)
    state.completed++
}

function stateKey(state: State): string {
    return state.columns
        .map((column) => column.down + ":" + String.fromCharCode(...column.cards.map((c) => c + 65)))
        .sort()
        .join("|") + "/" + state.stock.length
}

type Move = { action: SpiderAction; next: State; score: number }

function generateMoves(state: State): Move[] {
    const moves: Move[] = []
    const columns = state.columns
    const firstEmpty = columns.findIndex((column) => column.cards.length === 0)

    columns.forEach((column, from) => {
        if (column.cards.length === 0) {
            return
        }
        const start = runStart(column)
        for (let index = start; index < column.cards.length; index++) {
            const card = column.cards[index]
            const parent = index > column.down ? column.cards[index - 1] : undefined
            const sitsOnNextRank = parent !== undefined && rankOf(parent) === rankOf(card) + 1
            const revealsCard = index === column.down && column.down > 0
            const emptiesColumn = index === 0

            columns.forEach((target, to) => {
                if (to === from) {
                    return
                }
                const top = target.cards.at(-1)
                let score: number
                if (top === undefined) {
                    // Moving a whole column into an empty one changes nothing; one empty column stands for all.
                    if (emptiesColumn || to !== firstEmpty) {
                        return
                    }
                    score = revealsCard ? 1 : -3
                } else {
                    // Only the start of the run can go onto another card (a split of a same-suit run is a sideways move).
                    if (index !== start || rankOf(top) !== rankOf(card) + 1) {
                        return
                    }
                    const sameSuit = suitOf(top) === suitOf(card)
                    // Moving between two cards of the right rank gains nothing unless it lands on its own suit.
                    if (sitsOnNextRank && (!sameSuit || suitOf(parent) === suitOf(card))) {
                        return
                    }
                    score = (sameSuit ? 4 : 0) + (revealsCard ? 3 : 0) + (emptiesColumn ? 2 : 0)
                }
                const next = cloneState(state)
                const moved = next.columns[from].cards.splice(index)
                revealTop(next.columns[from])
                next.columns[to].cards.push(...moved)
                removeCompleted(next, to)
                moves.push({ action: { type: "move", from, index, to }, next, score })
            })
        }
    })

    moves.sort((a, b) => b.score - a.score)

    if (state.stock.length >= COLUMN_COUNT && firstEmpty === -1) {
        const next = cloneState(state)
        const stock = [...state.stock]
        next.columns.forEach((column) => {
            column.cards.push(stock.pop()!)
        })
        next.stock = stock
        next.columns.forEach((_, index) => removeCompleted(next, index))
        moves.push({ action: { type: "deal" }, next, score: -10 })
    }

    return moves
}

// How promising a position looks: fewer hidden cards, longer same-suit runs and
// free columns are what win Spider.
function evaluate(state: State): number {
    let score = state.completed * 200
    for (const column of state.columns) {
        const cards = column.cards
        if (cards.length === 0) {
            score += 25
            continue
        }
        score -= column.down * 12
        for (let i = column.down; i < cards.length - 1; i++) {
            if (rankOf(cards[i]) === rankOf(cards[i + 1]) + 1) {
                score += suitOf(cards[i]) === suitOf(cards[i + 1]) ? 6 : 1
            }
        }
    }
    return score
}

type SearchNode = { state: State; parent: SearchNode | null; action: SpiderAction | null; score: number }

// Binary max-heap on score.
class Heap {
    private items: SearchNode[] = []
    get size() { return this.items.length }
    push(node: SearchNode) {
        const items = this.items
        items.push(node)
        let i = items.length - 1
        while (i > 0) {
            const parent = (i - 1) >> 1
            if (items[parent].score >= items[i].score) break
            ;[items[parent], items[i]] = [items[i], items[parent]]
            i = parent
        }
    }
    pop(): SearchNode {
        const items = this.items
        const top = items[0]
        const last = items.pop()!
        if (items.length > 0) {
            items[0] = last
            let i = 0
            for (;;) {
                const left = i * 2 + 1
                const right = left + 1
                let best = i
                if (left < items.length && items[left].score > items[best].score) best = left
                if (right < items.length && items[right].score > items[best].score) best = right
                if (best === i) break
                ;[items[best], items[i]] = [items[i], items[best]]
                i = best
            }
        }
        return top
    }
}

function pathTo(node: SearchNode): SpiderAction[] {
    const actions: SpiderAction[] = []
    for (let current: SearchNode | null = node; current?.action; current = current.parent) {
        actions.push(current.action)
    }
    return actions.reverse()
}

export type SpiderStrategy = "auto" | "dfs" | "best-first" | "beam"

// "auto" tries a quick depth-first search (enough for most one-suit deals),
// then falls back to beam search, which does far better with two and four suits.
export function solveSpider(
    gameState: SpiderGameState,
    nodeLimit = 100_000,
    strategy: SpiderStrategy = "auto",
    beamWidth = 16,
): SolveResult {
    switch (strategy) {
        case "auto": {
            const quick = solveDepthFirst(gameState, Math.min(20_000, nodeLimit))
            if (quick.solved) return quick
            const beam = solveBeam(gameState, nodeLimit, beamWidth)
            return { ...beam, nodes: beam.nodes + quick.nodes }
        }
        case "dfs": return solveDepthFirst(gameState, nodeLimit)
        case "best-first": return solveBestFirst(gameState, nodeLimit)
        case "beam": return solveBeam(gameState, nodeLimit, beamWidth)
    }
}

// Searches one stock deal at a time. From each of the best few positions it explores
// the moves possible before the next deal, keeps the best positions it can deal from,
// deals, and repeats. The node budget is shared out evenly between all explorations.
function solveBeam(gameState: SpiderGameState, nodeLimit: number, beamWidth: number): SolveResult {
    const start = fromGameState(gameState)
    const levels = Math.floor(start.stock.length / COLUMN_COUNT) + 1
    const budget = Math.max(1, Math.floor(nodeLimit / (levels * beamWidth)))
    const visited = new Set<string>()
    let nodes = 0

    let beam: SearchNode[] = [{ state: start, parent: null, action: null, score: evaluate(start) }]

    for (let level = 0; level < levels && beam.length > 0; level++) {
        const dealable: SearchNode[] = []

        for (const root of beam) {
            const key = stateKey(root.state)
            if (visited.has(key)) continue
            visited.add(key)

            const open = new Heap()
            open.push(root)
            let expanded = 0

            while (open.size > 0 && expanded < budget) {
                const node = open.pop()
                expanded++
                nodes++
                for (const move of generateMoves(node.state)) {
                    const child: SearchNode = {
                        state: move.next,
                        parent: node,
                        action: move.action,
                        score: evaluate(move.next),
                    }
                    if (move.next.completed === 8) {
                        return { solved: true, actions: pathTo(child), nodes }
                    }
                    if (move.action.type === "deal") {
                        dealable.push(child)
                        continue
                    }
                    const childKey = stateKey(move.next)
                    if (visited.has(childKey)) continue
                    visited.add(childKey)
                    open.push(child)
                }
            }
        }

        // Keep the best distinct positions after the deal for the next round.
        dealable.sort((a, b) => b.score - a.score)
        const seen = new Set<string>()
        beam = []
        for (const node of dealable) {
            const key = stateKey(node.state)
            if (seen.has(key)) continue
            seen.add(key)
            beam.push(node)
            if (beam.length >= beamWidth) break
        }
    }

    return { solved: false, nodes }
}

// Depth-first search, trying the moves that improve the position most first.
function solveDepthFirst(gameState: SpiderGameState, nodeLimit: number): SolveResult {
    const visited = new Set<string>()
    let nodes = 0

    type Frame = { moves: Move[]; next: number }
    const path: SpiderAction[] = []
    const stack: Frame[] = []

    function enter(state: State): "won" | "pushed" | "dead" {
        if (state.completed === 8) {
            return "won"
        }
        const key = stateKey(state)
        if (visited.has(key)) {
            return "dead"
        }
        visited.add(key)
        nodes++
        const moves = generateMoves(state)
        const scored = moves.map((move) => ({
            move,
            rank: move.action.type === "deal" ? -Infinity : evaluate(move.next) + move.score,
        }))
        scored.sort((a, b) => b.rank - a.rank)
        stack.push({ moves: scored.map((entry) => entry.move), next: 0 })
        return "pushed"
    }

    if (enter(fromGameState(gameState)) === "won") {
        return { solved: true, actions: [], nodes }
    }

    while (stack.length > 0) {
        if (nodes > nodeLimit) {
            return { solved: false, nodes }
        }
        const frame = stack[stack.length - 1]
        if (frame.next >= frame.moves.length) {
            stack.pop()
            path.pop()
            continue
        }
        const move = frame.moves[frame.next++]
        path.push(move.action)
        const outcome = enter(move.next)
        if (outcome === "won") {
            return { solved: true, actions: [...path], nodes }
        }
        if (outcome === "dead") {
            path.pop()
        }
    }

    return { solved: false, nodes }
}

// Best-first search: always expands the most promising position found so far.
function solveBestFirst(
    gameState: SpiderGameState,
    nodeLimit: number,
): SolveResult {
    const start = fromGameState(gameState)
    const visited = new Set<string>([stateKey(start)])
    const open = new Heap()
    open.push({ state: start, parent: null, action: null, score: evaluate(start) })
    let nodes = 0

    while (open.size > 0) {
        if (nodes > nodeLimit) {
            return { solved: false, nodes }
        }
        const node = open.pop()
        nodes++
        for (const move of generateMoves(node.state)) {
            const child: SearchNode = {
                state: move.next,
                parent: node,
                action: move.action,
                score: evaluate(move.next),
            }
            if (move.next.completed === 8) {
                return { solved: true, actions: pathTo(child), nodes }
            }
            const key = stateKey(move.next)
            if (visited.has(key)) {
                continue
            }
            visited.add(key)
            open.push(child)
        }
    }

    return { solved: false, nodes }
}
