import { shuffleDeck, type RandomSource } from "@/games/common/deckUtils"
import { ALL_ANIMALS } from "./animals"
import type { AnimalKind, Ball, Board, Position } from "./types"

export const BOARD_SIZE = 10
export const MIN_MATCH = 3

const key = (row: number, column: number) => row * BOARD_SIZE + column

// A full board with all 9 animals as evenly represented as possible (11 or 12 of each)
// and no ready-made matches.
// Ball ids run from 1 to 100; new balls continue from 101.
export function createBoard(random: RandomSource = Math.random): Board {
    const kinds = ALL_ANIMALS
    const cellCount = BOARD_SIZE * BOARD_SIZE

    let grid: AnimalKind[][] | null = null
    for (let attempt = 0; attempt < 500 && !grid; attempt++) {
        grid = tryFillWithoutMatches(kinds, cellCount, random)
    }
    // Practically never needed: fall back to a plain shuffle rather than fail.
    if (!grid) {
        const pool = shuffleDeck(Array.from({ length: cellCount }, (_, index) => kinds[index % kinds.length]), random)
        grid = Array.from({ length: BOARD_SIZE }, (_, row) => pool.slice(row * BOARD_SIZE, (row + 1) * BOARD_SIZE))
    }

    let nextId = 1
    return grid.map((row) => row.map((kind) => ({ id: nextId++, kind })))
}

// Fills the board cell by cell, never placing an animal where it would join a group of 3,
// and favouring the animals with the most balls still to place. Returns null if it gets stuck.
function tryFillWithoutMatches(kinds: AnimalKind[], cellCount: number, random: RandomSource): AnimalKind[][] | null {
    const remaining = new Map<AnimalKind, number>()
    kinds.forEach((kind, index) => {
        remaining.set(kind, Math.floor(cellCount / kinds.length) + (index < cellCount % kinds.length ? 1 : 0))
    })

    const grid: (AnimalKind | null)[][] = Array.from({ length: BOARD_SIZE }, () => Array(BOARD_SIZE).fill(null))

    for (let row = 0; row < BOARD_SIZE; row++) {
        for (let column = 0; column < BOARD_SIZE; column++) {
            const candidates = kinds.filter((kind) =>
                (remaining.get(kind) ?? 0) > 0 && groupSizeIfPlaced(grid, row, column, kind) < MIN_MATCH,
            )
            if (candidates.length === 0) {
                return null
            }
            const total = candidates.reduce((sum, kind) => sum + remaining.get(kind)!, 0)
            let pick = random() * total
            let chosen = candidates[candidates.length - 1]
            for (const kind of candidates) {
                pick -= remaining.get(kind)!
                if (pick < 0) {
                    chosen = kind
                    break
                }
            }
            grid[row][column] = chosen
            remaining.set(chosen, remaining.get(chosen)! - 1)
        }
    }

    return grid as AnimalKind[][]
}

// Size of the same-animal group a ball of `kind` would be part of at (row, column).
function groupSizeIfPlaced(grid: (AnimalKind | null)[][], row: number, column: number, kind: AnimalKind): number {
    const seen = new Set<number>([key(row, column)])
    const stack: Position[] = [{ row, column }]
    while (stack.length > 0) {
        const cell = stack.pop()!
        for (const [dr, dc] of DIRECTIONS) {
            const r = cell.row + dr
            const c = cell.column + dc
            if (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) continue
            if (grid[r][c] !== kind || seen.has(key(r, c))) continue
            seen.add(key(r, c))
            stack.push({ row: r, column: c })
        }
    }
    return seen.size
}

const DIRECTIONS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const

// Cells (as row * 10 + column) in a group of 3 or more of the same animal that touch
// side by side, horizontally or vertically: lines, but also L, T and other shapes.
export function findMatches(board: Board): Set<number> {
    const matched = new Set<number>()
    const seen = new Set<number>()

    for (let row = 0; row < BOARD_SIZE; row++) {
        for (let column = 0; column < BOARD_SIZE; column++) {
            const ball = board[row][column]
            if (!ball || seen.has(key(row, column))) {
                continue
            }

            const group: number[] = []
            const stack: Position[] = [{ row, column }]
            seen.add(key(row, column))
            while (stack.length > 0) {
                const cell = stack.pop()!
                group.push(key(cell.row, cell.column))
                for (const [dr, dc] of DIRECTIONS) {
                    const r = cell.row + dr
                    const c = cell.column + dc
                    if (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) continue
                    if (board[r][c]?.kind !== ball.kind || seen.has(key(r, c))) continue
                    seen.add(key(r, c))
                    stack.push({ row: r, column: c })
                }
            }

            if (group.length >= MIN_MATCH) {
                group.forEach((cell) => matched.add(cell))
            }
        }
    }

    return matched
}

export function isAdjacent(a: Position, b: Position): boolean {
    return Math.abs(a.row - b.row) + Math.abs(a.column - b.column) === 1
}

// Swaps two neighbouring balls. Any swap is allowed; it does not have to make a match.
export function swapBalls(board: Board, a: Position, b: Position): Board | null {
    const first = board[a.row]?.[a.column]
    const second = board[b.row]?.[b.column]
    if (!first || !second || !isAdjacent(a, b)) {
        return null
    }
    const next = board.map((row) => [...row])
    next[a.row][a.column] = second
    next[b.row][b.column] = first
    return next
}

// Removes the matched balls and lets the balls above fall into the gaps.
export function clearAndDrop(board: Board, matched: Set<number>): Board {
    const next: Board = Array.from({ length: BOARD_SIZE }, () => Array<Ball | null>(BOARD_SIZE).fill(null))

    for (let column = 0; column < BOARD_SIZE; column++) {
        let target = BOARD_SIZE - 1
        for (let row = BOARD_SIZE - 1; row >= 0; row--) {
            const ball = board[row][column]
            if (ball && !matched.has(key(row, column))) {
                next[target--][column] = ball
            }
        }
    }

    return next
}

// Fills every empty cell with a new random animal dropping in from above the board.
// `spawned` tells how many rows each new ball falls (for the drop-in animation).
export function refill(
    board: Board,
    nextId: number,
    random: RandomSource = Math.random,
): { board: Board; spawned: Map<number, number>; nextId: number } {
    const next = board.map((row) => [...row])
    const spawned = new Map<number, number>()

    for (let column = 0; column < BOARD_SIZE; column++) {
        // After gravity the empty cells are the top ones of the column.
        let empty = 0
        while (empty < BOARD_SIZE && !next[empty][column]) {
            empty++
        }
        for (let row = 0; row < empty; row++) {
            const ball = { id: nextId++, kind: ALL_ANIMALS[Math.floor(random() * ALL_ANIMALS.length)] }
            next[row][column] = ball
            spawned.set(ball.id, empty)
        }
    }

    return { board: next, spawned, nextId }
}
