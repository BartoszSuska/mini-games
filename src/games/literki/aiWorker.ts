/// <reference lib="webworker" />
// Runs the computer player's search off the main thread, so the page never freezes.
import { AI_SETTINGS, buildVocabulary, chooseMove, type AiDecision, type Vocabulary } from "./ai";
import type { AiLevel, Board, Tile } from "./types";

export type AiRequest = { id: number; board: Board; rack: Tile[]; bagSize: number; level: AiLevel };
export type AiResponse = { id: number; decision: AiDecision } | { id: number; error: string };

let wordList: Promise<string[]> | null = null;
const vocabularies = new Map<AiLevel, Vocabulary>();

// Common words, most frequent first (built by scripts/build-literki-ai-words.mjs).
function loadWords(): Promise<string[]> {
    wordList ??= fetch(`${import.meta.env.BASE_URL}literki/ai-words.txt`)
        .then((response) => {
            if (!response.ok) throw new Error(`ai-words.txt: ${response.status}`);
            return response.text();
        })
        .then((text) => text.split("\n").filter(Boolean));
    wordList.catch(() => { wordList = null; });
    return wordList;
}

async function vocabularyFor(level: AiLevel): Promise<Vocabulary> {
    let vocabulary = vocabularies.get(level);
    if (!vocabulary) {
        const words = await loadWords();
        vocabulary = buildVocabulary(words.slice(0, AI_SETTINGS[level].vocabulary));
        vocabularies.set(level, vocabulary);
    }
    return vocabulary;
}

self.onmessage = async (event: MessageEvent<AiRequest>) => {
    const { id, board, rack, bagSize, level } = event.data;
    try {
        const decision = chooseMove(board, rack, bagSize, level, await vocabularyFor(level));
        self.postMessage({ id, decision } satisfies AiResponse);
    } catch (error) {
        self.postMessage({ id, error: String(error) } satisfies AiResponse);
    }
};
