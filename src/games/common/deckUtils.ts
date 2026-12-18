export type RandomSource = () => number;

// Shuffles a copy of the deck. Pass a seeded random source (see createSeededRandom)
// to get the same order every time for the same seed.
export function shuffleDeck<T>(deck: T[], random: RandomSource = Math.random): T[] {
    const shuffledDeck = [...deck];

    for (let i = shuffledDeck.length - 1; i > 0; i--) {
        const randomIndex = Math.floor(random() * (i + 1));

        [shuffledDeck[i], shuffledDeck[randomIndex]] =
            [shuffledDeck[randomIndex], shuffledDeck[i]];
    }

    return shuffledDeck;
}

// Mulberry32: a small, fast PRNG. The same seed always gives the same sequence,
// which is what makes the pre-checked deal lists reproducible.
export function createSeededRandom(seed: number): RandomSource {
    let state = seed >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let t = state;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function pickRandom<T>(items: readonly T[], exclude?: T): T {
    const choices =
        items.length > 1 && exclude !== undefined
            ? items.filter((item) => item !== exclude)
            : items;

    return choices[Math.floor(Math.random() * choices.length)];
}
