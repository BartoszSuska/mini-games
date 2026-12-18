// Klondike solver used offline (scripts/generate-deals.mjs) to find winnable deals.
// It sees every card, including face-down ones, and searches for any winning line.
// It plays by the same rules as game.ts: draw 1 or 3, unlimited passes through the stock.
// It never moves cards back off a foundation, which only makes it stricter.
// A deal it solves is winnable; a deal it gives up on is simply not used.

import type { Card, Suit } from "@/games/common/typesUtils"
import type { Difficulty, GameState } from "./types"

export type SolitaireAction =
    | { type: "stock" }                                   // one click on the stock (draw or recycle)
    | { type: "wasteToFoundation" }
    | { type: "wasteToTableau"; to: number }
    | { type: "tableauToFoundation"; from: number }
    | { type: "tableauToTableau"; from: number; index: number; to: number }

export type SolveResult =
    | { solved: true; actions: SolitaireAction[]; nodes: number }
    | { solved: false; nodes: number }

const SUITS: Suit[] = ["hearts", "diamonds", "clubs", "spades"]

// Cards are numbers: suit * 13 + (rank - 1). Hearts and diamonds (suits 0, 1) are red.
const suitOf = (card: number) => Math.floor(card / 13)
const rankOf = (card: number) => (card % 13) + 1
const isRed = (card: number) => suitOf(card) < 2

type Column = { cards: number[]; down: number }

type State = {
    columns: Column[]
    foundations: number[]  // cards on each suit's foundation, indexed by suit
    // Stock and waste as one sequence: waste (bottom to top) followed by the stock
    // in the order it will be drawn. Drawing and recycling only move `pointer`
    // (the waste size), so `pile` stays the same until a card is played from it.
    pile: number[]
    pointer: number
}

function toCardNumber(card: Card): number {
    return SUITS.indexOf(card.suit) * 13 + card.rank - 1
}

function fromGameState(gameState: GameState): State {
    return {
        columns: gameState.tableau.map((column) => ({
            cards: column.map(toCardNumber),
            down: column.filter((card) => !card.faceUp).length,
        })),
        foundations: [0, 0, 0, 0],
        pile: [
            ...gameState.waste.map(toCardNumber),
            ...[...gameState.stock].reverse().map(toCardNumber),
        ],
        pointer: gameState.waste.length,
    }
}

function canGoToFoundation(state: State, card: number): boolean {
    return state.foundations[suitOf(card)] === rankOf(card) - 1
}

// A card is safe to send home when no card that could still need it as a parent is left out.
function isSafeForFoundation(state: State, card: number): boolean {
    const rank = rankOf(card)
    if (rank <= 2) {
        return true
    }
    const opposite = isRed(card) ? [2, 3] : [0, 1]
    return opposite.every((suit) => state.foundations[suit] >= rank - 1)
}

function canStack(card: number, onto: number): boolean {
    return rankOf(onto) === rankOf(card) + 1 && isRed(onto) !== isRed(card)
}

function cloneState(state: State): State {
    return {
        columns: state.columns.map((column) => ({ cards: [...column.cards], down: column.down })),
        foundations: [...state.foundations],
        pile: [...state.pile],
        pointer: state.pointer,
    }
}

function removeFromColumn(column: Column, index: number): number[] {
    const moved = column.cards.splice(index)
    if (column.down > 0 && column.down >= column.cards.length) {
        column.down = column.cards.length - 1
    }
    if (column.cards.length === 0) {
        column.down = 0
    }
    return moved
}

// Every waste card the player can reach by clicking the stock, with the click count.
function reachableWaste(state: State, drawCount: number): { pointer: number; clicks: number }[] {
    const length = state.pile.length
    const result: { pointer: number; clicks: number }[] = []
    if (length === 0) {
        return result
    }
    const seen = new Set<number>()
    let pointer = state.pointer
    let clicks = 0
    while (!seen.has(pointer)) {
        seen.add(pointer)
        if (pointer > 0) {
            result.push({ pointer, clicks })
        }
        pointer = pointer === length ? 0 : Math.min(pointer + drawCount, length)
        clicks++
    }
    return result
}

function stateKey(state: State): string {
    const columns = state.columns
        .map((column) => column.down + ":" + String.fromCharCode(...column.cards.map((c) => c + 65)))
        .sort()
        .join("|")
    return columns + "/" + state.foundations.join(",") + "/" +
        String.fromCharCode(...state.pile.map((c) => c + 65)) + state.pointer
}

type Move = { actions: SolitaireAction[]; next: State }

function stockClicks(clicks: number): SolitaireAction[] {
    return Array.from({ length: clicks }, () => ({ type: "stock" as const }))
}

function takeFromPile(state: State, pointer: number): { next: State; card: number } {
    const next = cloneState(state)
    const card = next.pile[pointer - 1]
    next.pile.splice(pointer - 1, 1)
    next.pointer = pointer - 1
    return { next, card }
}

// Sends every safe card home. Returns the actions taken (applied to `state` in place).
function applySafeMoves(state: State): SolitaireAction[] {
    const actions: SolitaireAction[] = []
    let moved = true
    while (moved) {
        moved = false
        for (let from = 0; from < state.columns.length; from++) {
            const column = state.columns[from]
            const card = column.cards.at(-1)
            if (card !== undefined && canGoToFoundation(state, card) && isSafeForFoundation(state, card)) {
                removeFromColumn(column, column.cards.length - 1)
                state.foundations[suitOf(card)]++
                actions.push({ type: "tableauToFoundation", from })
                moved = true
            }
        }
        if (state.pointer > 0) {
            const card = state.pile[state.pointer - 1]
            if (canGoToFoundation(state, card) && isSafeForFoundation(state, card)) {
                state.pile.splice(state.pointer - 1, 1)
                state.pointer--
                state.foundations[suitOf(card)]++
                actions.push({ type: "wasteToFoundation" })
                moved = true
            }
        }
    }
    return actions
}

function generateMoves(state: State, drawCount: number): Move[] {
    const toFoundation: Move[] = []
    const reveal: Move[] = []
    const fromWaste: Move[] = []
    const other: Move[] = []
    const columns = state.columns

    // Tableau top card to foundation.
    columns.forEach((column, from) => {
        const card = column.cards.at(-1)
        if (card !== undefined && canGoToFoundation(state, card)) {
            const next = cloneState(state)
            removeFromColumn(next.columns[from], column.cards.length - 1)
            next.foundations[suitOf(card)]++
            toFoundation.push({ actions: [{ type: "tableauToFoundation", from }], next })
        }
    })

    // Tableau to tableau.
    columns.forEach((column, from) => {
        for (let index = column.down; index < column.cards.length; index++) {
            const card = column.cards[index]
            const revealsCard = index === column.down && column.down > 0
            const emptiesColumn = index === 0
            const exposed = index > 0 ? column.cards[index - 1] : undefined
            // Splitting a face-up run only helps when it frees the card underneath for its foundation.
            const freesFoundationCard =
                index > column.down && exposed !== undefined && canGoToFoundation(state, exposed)
            if (!revealsCard && !emptiesColumn && !freesFoundationCard) {
                continue
            }
            columns.forEach((target, to) => {
                if (to === from) {
                    return
                }
                const top = target.cards.at(-1)
                const fits = top === undefined ? rankOf(card) === 13 && !emptiesColumn : canStack(card, top)
                if (!fits) {
                    return
                }
                const next = cloneState(state)
                const moved = removeFromColumn(next.columns[from], index)
                next.columns[to].cards.push(...moved)
                const move = { actions: [{ type: "tableauToTableau" as const, from, index, to }], next }
                if (revealsCard) {
                    reveal.push(move)
                } else {
                    other.push(move)
                }
            })
        }
    })

    // Any reachable waste card to a foundation or the tableau.
    for (const { pointer, clicks } of reachableWaste(state, drawCount)) {
        const card = state.pile[pointer - 1]
        if (canGoToFoundation(state, card)) {
            const { next } = takeFromPile(state, pointer)
            next.foundations[suitOf(card)]++
            toFoundation.push({ actions: [...stockClicks(clicks), { type: "wasteToFoundation" }], next })
        }
        let usedEmptyColumn = false
        columns.forEach((target, to) => {
            const top = target.cards.at(-1)
            const isEmpty = top === undefined
            if (isEmpty ? rankOf(card) !== 13 || usedEmptyColumn : !canStack(card, top)) {
                return
            }
            if (isEmpty) {
                usedEmptyColumn = true // all empty columns are equivalent
            }
            const { next } = takeFromPile(state, pointer)
            next.columns[to].cards.push(card)
            fromWaste.push({ actions: [...stockClicks(clicks), { type: "wasteToTableau", to }], next })
        })
    }

    reveal.sort((a, b) => {
        const downOf = (move: Move) => {
            const action = move.actions[0]
            return action.type === "tableauToTableau" ? columns[action.from].down : 0
        }
        return downOf(b) - downOf(a)
    })

    return [...toFoundation, ...reveal, ...fromWaste, ...other]
}

export function solveSolitaire(
    gameState: GameState,
    difficulty: Difficulty,
    nodeLimit = 200_000,
): SolveResult {
    const drawCount = difficulty === "easy" ? 1 : 3
    const visited = new Set<string>()
    let nodes = 0

    const start = fromGameState(gameState)

    // Iterative DFS so long solutions cannot overflow the call stack.
    type Frame = { moves: Move[]; next: number; actions: SolitaireAction[] }
    const path: SolitaireAction[][] = []
    const stack: Frame[] = []

    function enter(state: State, actionsToHere: SolitaireAction[]): "won" | "pushed" | "dead" {
        const safe = applySafeMoves(state)
        const actions = [...actionsToHere, ...safe]
        if (state.foundations.every((count) => count === 13)) {
            path.push(actions)
            return "won"
        }
        const key = stateKey(state)
        if (visited.has(key)) {
            return "dead"
        }
        visited.add(key)
        nodes++
        path.push(actions)
        stack.push({ moves: generateMoves(state, drawCount), next: 0, actions })
        return "pushed"
    }

    if (enter(start, []) === "won") {
        return { solved: true, actions: path.flat(), nodes }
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
        const outcome = enter(move.next, move.actions)
        if (outcome === "won") {
            return { solved: true, actions: path.flat(), nodes }
        }
    }

    return { solved: false, nodes }
}
