import { createSeededRandom, pickRandom, shuffleDeck } from "@/games/common/deckUtils"
import { createSpiderDeck } from "./deck"
import { dealSpiderGame } from "./game"
import type { SpiderDifficulty, SpiderGameState } from "./types"
// Seeds of deals the solver has won, per difficulty. Regenerate with `npm run generate-deals`.
import winnableDeals from "./deals.json"

// The one place a seed becomes a deal. The deal generator uses it too, so a seed
// that was checked offline always produces the same layout in the game.
export function dealSeededSpiderGame(seed: number, difficulty: SpiderDifficulty): SpiderGameState {
    return dealSpiderGame(shuffleDeck(createSpiderDeck(difficulty), createSeededRandom(seed)), difficulty)
}

// Picks a winnable deal, avoiding the one just played.
export function pickWinnableSpiderSeed(difficulty: SpiderDifficulty, previousSeed?: number): number {
    const seeds: number[] = (winnableDeals as Partial<Record<SpiderDifficulty, number[]>>)[difficulty] ?? []

    if (seeds.length === 0) {
        // No checked deals for this mode: fall back to a random (possibly unwinnable) shuffle.
        return Math.floor(Math.random() * 2 ** 32)
    }

    return pickRandom(seeds, previousSeed)
}
