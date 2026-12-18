// Finds winnable deals for every mode and writes them to the deal lists the games load.
// Run with: npm run generate-deals  (options: --count=N --limit=NODES --only=easy,one-suit,...)
//
// Every deal is built exactly as the game builds it (deck -> seeded shuffle -> deal), solved,
// and the solution is then replayed through the game's own move functions. A seed is kept only
// if that replay ends in a win, so a solver mistake can never let an unwinnable deal through.

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { dealSeededGame } from "@/games/solitaire/deals"
import {
    drawFromStock, getFoundationIndex, moveCardToFoundation, moveCardToTableau, recycleWaste,
} from "@/games/solitaire/game"
import { solveSolitaire, type SolitaireAction } from "@/games/solitaire/solver"
import type { Difficulty, GameState } from "@/games/solitaire/types"
import { dealSeededSpiderGame } from "@/games/spider/deals"
import { dealFromStock, moveSequenceToTableau } from "@/games/spider/game"
import { solveSpider, type SpiderAction, type SpiderStrategy } from "@/games/spider/solver"
import type { SpiderDifficulty, SpiderGameState } from "@/games/spider/types"

function applySolitaireAction(state: GameState, action: SolitaireAction): GameState {
    switch (action.type) {
        case "stock":
            return state.stock.length > 0 ? drawFromStock(state) : recycleWaste(state)
        case "wasteToFoundation": {
            const card = state.waste.at(-1)!
            return moveCardToFoundation(state, card, { type: "waste" }, getFoundationIndex(card, state.foundations))
        }
        case "wasteToTableau":
            return moveCardToTableau(state, state.waste.at(-1)!, { type: "waste" }, action.to)
        case "tableauToFoundation": {
            const card = state.tableau[action.from].at(-1)!
            return moveCardToFoundation(
                state, card, { type: "tableau", columnIndex: action.from }, getFoundationIndex(card, state.foundations),
            )
        }
        case "tableauToTableau":
            return moveCardToTableau(
                state, state.tableau[action.from][action.index], { type: "tableau", columnIndex: action.from }, action.to,
            )
    }
}

export function replaySolitaire(state: GameState, actions: SolitaireAction[]): boolean {
    for (const action of actions) {
        const next = applySolitaireAction(state, action)
        if (next === state) {
            return false // the game refused a move the solver made
        }
        state = next
    }
    return state.foundations.every((foundation) => foundation.length === 13)
}

export function replaySpider(state: SpiderGameState, actions: SpiderAction[]): boolean {
    for (const action of actions) {
        let next: SpiderGameState
        if (action.type === "deal") {
            next = dealFromStock(state)
        } else {
            const result = moveSequenceToTableau(
                state.tableau, state.completedSequences, action.from, action.index, action.to,
            )
            next = result.tableau === state.tableau ? state : { ...state, ...result }
        }
        if (next === state) {
            return false
        }
        state = next
    }
    return state.completedSequences.length === 8
}

type Mode =
    | { game: "solitaire"; difficulty: Difficulty }
    | { game: "spider"; difficulty: SpiderDifficulty }

const MODES: Mode[] = [
    { game: "solitaire", difficulty: "easy" },
    { game: "solitaire", difficulty: "hard" },
    { game: "spider", difficulty: "one-suit" },
    { game: "spider", difficulty: "two-suit" },
    { game: "spider", difficulty: "four-suit" },
]

type SearchOptions = { nodeLimit: number; strategy: SpiderStrategy; beamWidth: number }

function findDeals(mode: Mode, count: number, maxSeeds: number, { nodeLimit, strategy, beamWidth }: SearchOptions) {
    const seeds: number[] = []
    let tried = 0
    let unsolved = 0
    let replayFailures = 0
    const started = Date.now()

    for (let seed = 1; seeds.length < count && seed <= maxSeeds; seed++) {
        tried++
        let won: boolean
        if (mode.game === "solitaire") {
            const result = solveSolitaire(dealSeededGame(seed, mode.difficulty), mode.difficulty, nodeLimit)
            if (!result.solved) { unsolved++; continue }
            won = replaySolitaire(dealSeededGame(seed, mode.difficulty), result.actions)
        } else {
            const result = solveSpider(dealSeededSpiderGame(seed, mode.difficulty), nodeLimit, strategy, beamWidth)
            if (!result.solved) { unsolved++; continue }
            won = replaySpider(dealSeededSpiderGame(seed, mode.difficulty), result.actions)
        }
        if (won) {
            seeds.push(seed)
        } else {
            replayFailures++
        }
    }

    const seconds = (Date.now() - started) / 1000
    console.log(
        `${mode.game} ${mode.difficulty}: kept ${seeds.length} of ${tried} deals ` +
        `(${unsolved} not solved, ${replayFailures} failed replay) in ${seconds.toFixed(1)}s`,
    )
    return seeds
}

function readOption(args: string[], name: string): string | undefined {
    return args.find((arg) => arg.startsWith(`--${name}=`))?.split("=")[1]
}

export function main(args: string[]) {
    const count = Number(readOption(args, "count") ?? 500)
    const nodeLimit = Number(readOption(args, "limit") ?? 100_000)
    const maxSeeds = Number(readOption(args, "max-seeds") ?? count * 20)
    const only = readOption(args, "only")?.split(",")
    const write = !args.includes("--dry-run")

    const solitaire: Partial<Record<Difficulty, number[]>> = {}
    const spider: Partial<Record<SpiderDifficulty, number[]>> = {}

    for (const mode of MODES) {
        if (only && !only.includes(mode.difficulty)) {
            continue
        }
        const strategy = (readOption(args, "strategy") ?? "auto") as SpiderStrategy
        const beamWidth = Number(readOption(args, "beam") ?? 16)
        const seeds = findDeals(mode, count, maxSeeds, { nodeLimit, strategy, beamWidth })
        if (mode.game === "solitaire") {
            solitaire[mode.difficulty] = seeds
        } else {
            spider[mode.difficulty] = seeds
        }
    }

    if (!write) {
        return
    }
    if (Object.keys(solitaire).length > 0) {
        writeDeals("src/games/solitaire/deals.json", solitaire)
    }
    if (Object.keys(spider).length > 0) {
        writeDeals("src/games/spider/deals.json", spider)
    }
}

// Merges into the existing file so a run with --only keeps the other modes' lists.
function writeDeals(path: string, deals: Record<string, number[]>) {
    const existing: Record<string, number[]> = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {}
    const lines = Object.entries({ ...existing, ...deals }).map(([mode, seeds]) => `  "${mode}": [${seeds.join(",")}]`)
    writeFileSync(path, `{\n${lines.join(",\n")}\n}\n`)
    console.log(`wrote ${path}`)
}
