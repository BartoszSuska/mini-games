import { createSeededRandom, pickRandom, shuffleDeck } from "@/games/common/deckUtils"
import { createDeck } from "./deck"
import { dealGame } from "./game"
import type { Difficulty, GameState } from "./types"
// Seeds of deals the solver has won, per difficulty. Regenerate with `npm run generate-deals`.
import winnableDeals from "./deals.json"

// The one place a seed becomes a deal. The deal generator uses it too, so a seed
// that was checked offline always produces the same layout in the game.
export function dealSeededGame(seed: number, difficulty: Difficulty): GameState {
    return dealGame(shuffleDeck(createDeck(), createSeededRandom(seed)), difficulty)
}

// Picks a winnable deal, avoiding the one just played.
export function pickWinnableSeed(difficulty: Difficulty, previousSeed?: number): number {
    const seeds: number[] = (winnableDeals as Partial<Record<Difficulty, number[]>>)[difficulty] ?? []

    if (seeds.length === 0) {
        // No checked deals for this mode: fall back to a random (possibly unwinnable) shuffle.
        return Math.floor(Math.random() * 2 ** 32)
    }

    return pickRandom(seeds, previousSeed)
}
