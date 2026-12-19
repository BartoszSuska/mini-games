// The computer player: finds every move it can make with its own (limited) vocabulary,
// then picks one according to its level. Runs in a worker (aiWorker.ts).
import { BOARD_SIZE, CENTER, RACK_SIZE, checkPlacement } from "./game";
import { LETTERS } from "./tiles";
import type { AiLevel, Board, Placement, Tile } from "./types";

type LevelSettings = {
    // How many of the most common words (public/literki/ai-words.txt) the level knows.
    vocabulary: number;
    // Most tiles it lays down in one move.
    maxTiles: number;
    // Which moves it picks from, as a share of all its moves sorted from worst to best.
    pick: [number, number];
    // Leaves two-letter words alone when it has anything longer.
    avoidTwoLetterWords: boolean;
};

export const AI_SETTINGS: Record<AiLevel, LevelSettings> = {
    easy: { vocabulary: 3000, maxTiles: 4, pick: [0.15, 0.55], avoidTwoLetterWords: true },
    normal: { vocabulary: 12000, maxTiles: 7, pick: [0.6, 0.88], avoidTwoLetterWords: true },
    hard: { vocabulary: Infinity, maxTiles: 7, pick: [0.95, 1], avoidTwoLetterWords: false },
};

export type AiDecision =
    | { kind: "play"; placements: Placement[]; points: number; words: string[] }
    | { kind: "exchange"; tileIds: number[] }
    | { kind: "pass" };

type TrieNode = { next: Map<string, TrieNode>; end: boolean };

export type Vocabulary = { trie: TrieNode; words: Set<string> };

export function buildVocabulary(words: string[]): Vocabulary {
    const trie: TrieNode = { next: new Map(), end: false };
    const set = new Set<string>();
    for (const raw of words) {
        const word = raw.trim().toUpperCase();
        if (word.length < 2) continue;
        set.add(word);
        let node = trie;
        for (const letter of word) {
            let child = node.next.get(letter);
            if (!child) {
                child = { next: new Map(), end: false };
                node.next.set(letter, child);
            }
            node = child;
        }
        node.end = true;
    }
    return { trie, words: set };
}

type Grid = (string | null)[][];

// Tiles on the rack, grouped so the search can take "any E" or "the blank".
class RackPool {
    private byLetter = new Map<string, number[]>();
    private blanks: number[] = [];

    constructor(rack: Tile[]) {
        for (const tile of rack) {
            if (tile.letter === null) this.blanks.push(tile.id);
            else this.byLetter.set(tile.letter, [...(this.byLetter.get(tile.letter) ?? []), tile.id]);
        }
    }

    has(letter: string) {
        return (this.byLetter.get(letter)?.length ?? 0) > 0;
    }

    take(letter: string): number | undefined {
        return this.byLetter.get(letter)?.pop();
    }

    giveBack(letter: string, id: number) {
        this.byLetter.get(letter)!.push(id);
    }

    takeBlank(): number | undefined {
        return this.blanks.pop();
    }

    giveBackBlank(id: number) {
        this.blanks.push(id);
    }

    get hasBlank() {
        return this.blanks.length > 0;
    }
}

type Found = { row: number; column: number; letter: string; blank: boolean; tileId: number }[];

// Every legal move made of vocabulary words, as placements on the real board.
// Classic anchor-and-extend search (the left part, then right across the anchor), run along
// rows and, on the transposed board, along columns.
export function findMoves(board: Board, rack: Tile[], vocabulary: Vocabulary, maxTiles = RACK_SIZE): Placement[][] {
    const letters: Grid = board.map((row) => row.map((cell) => cell?.letter ?? null));
    const transposed: Grid = letters[0].map((_, column) => letters.map((row) => row[column]));
    const empty = letters.every((row) => row.every((cell) => cell === null));
    const moves = new Map<string, Placement[]>();

    const collect = (grid: Grid, across: boolean) => {
        for (const found of searchGrid(grid, rack, vocabulary, maxTiles, empty)) {
            const placements = found.map((p) => ({
                row: across ? p.row : p.column,
                column: across ? p.column : p.row,
                letter: p.letter,
                blank: p.blank,
                tileId: p.tileId,
            }));
            const key = placements.map((p) => `${p.row}.${p.column}.${p.letter}.${p.blank ? 1 : 0}`).sort().join("|");
            if (!moves.has(key)) moves.set(key, placements);
        }
    };
    collect(letters, true);
    collect(transposed, false);
    return [...moves.values()];
}

function searchGrid(grid: Grid, rack: Tile[], vocabulary: Vocabulary, maxTiles: number, boardEmpty: boolean): Found[] {
    const results: Found[] = [];
    const pool = new RackPool(rack);

    for (let row = 0; row < BOARD_SIZE; row++) {
        const line = grid[row];

        // Letters allowed in each empty square by the words they would make up and down.
        const crossCheck: (Set<string> | null)[] = line.map((cell, column) => {
            if (cell !== null) return null;
            let above = "";
            for (let r = row - 1; r >= 0 && grid[r][column]; r--) above = grid[r][column] + above;
            let below = "";
            for (let r = row + 1; r < BOARD_SIZE && grid[r][column]; r++) below += grid[r][column];
            if (!above && !below) return null;
            const allowed = new Set<string>();
            for (const letter of LETTERS) {
                if (vocabulary.words.has(above + letter + below)) allowed.add(letter);
            }
            return allowed;
        });

        const isAnchor = line.map((cell, column) => {
            if (cell !== null) return false;
            if (boardEmpty) return row === CENTER && column === CENTER;
            return !!(line[column - 1] || line[column + 1] || grid[row - 1]?.[column] || grid[row + 1]?.[column]);
        });

        const placed: Found = [];

        const fits = (column: number, letter: string) => {
            const allowed = crossCheck[column];
            return allowed === null || allowed.has(letter);
        };

        const extendRight = (node: TrieNode, column: number, anchor: number) => {
            if (column >= BOARD_SIZE || line[column] === null) {
                if (node.end && column > anchor && placed.length > 0) results.push(placed.map((p) => ({ ...p })));
                if (column >= BOARD_SIZE || placed.length >= maxTiles) return;
                for (const [letter, child] of node.next) {
                    if (!fits(column, letter)) continue;
                    const id = pool.take(letter);
                    if (id !== undefined) {
                        placed.push({ row, column, letter, blank: false, tileId: id });
                        extendRight(child, column + 1, anchor);
                        placed.pop();
                        pool.giveBack(letter, id);
                    }
                    if (pool.hasBlank) {
                        const blankId = pool.takeBlank()!;
                        placed.push({ row, column, letter, blank: true, tileId: blankId });
                        extendRight(child, column + 1, anchor);
                        placed.pop();
                        pool.giveBackBlank(blankId);
                    }
                }
                return;
            }
            const child = node.next.get(line[column]!);
            if (child) extendRight(child, column + 1, anchor);
        };

        // Left part: tiles from the rack in the empty squares before the anchor.
        const leftPart = (node: TrieNode, anchor: number, limit: number, partLength: number) => {
            extendRight(node, anchor, anchor);
            if (limit === 0 || placed.length >= maxTiles - 1) return;
            for (const [letter, child] of node.next) {
                const id = pool.take(letter);
                const blankId = id === undefined && pool.hasBlank ? pool.takeBlank() : undefined;
                if (id === undefined && blankId === undefined) continue;
                // The part is built left to right, so every square shifts one to the left.
                for (const p of placed) p.column -= 1;
                placed.push({ row, column: anchor - 1, letter, blank: id === undefined, tileId: (id ?? blankId)! });
                leftPart(child, anchor, limit - 1, partLength + 1);
                placed.pop();
                for (const p of placed) p.column += 1;
                if (id !== undefined) pool.giveBack(letter, id);
                else pool.giveBackBlank(blankId!);
            }
        };

        for (let anchor = 0; anchor < BOARD_SIZE; anchor++) {
            if (!isAnchor[anchor]) continue;
            if (anchor > 0 && line[anchor - 1] !== null) {
                // Letters already on the board right before the anchor start the word.
                let start = anchor - 1;
                while (start > 0 && line[start - 1] !== null) start--;
                let node: TrieNode | undefined = vocabulary.trie;
                for (let c = start; c < anchor && node; c++) node = node.next.get(line[c]!);
                if (node) extendRight(node, anchor, anchor);
            } else {
                let limit = 0;
                for (let c = anchor - 1; c >= 0 && line[c] === null && !isAnchor[c]; c--) limit++;
                leftPart(vocabulary.trie, anchor, Math.min(limit, maxTiles - 1), 0);
            }
        }
    }
    return results;
}

// The computer's turn: a move from the right part of its options, or else swap tiles / pass.
export function chooseMove(
    board: Board,
    rack: Tile[],
    bagSize: number,
    level: AiLevel,
    vocabulary: Vocabulary,
    random: () => number = Math.random,
): AiDecision {
    const settings = AI_SETTINGS[level];
    const scored = findMoves(board, rack, vocabulary, settings.maxTiles)
        .map((placements) => ({ placements, check: checkPlacement(board, placements) }))
        .filter((move) => move.check.ok)
        .map((move) => {
            const check = move.check as Extract<typeof move.check, { ok: true }>;
            return {
                placements: move.placements,
                points: check.points,
                words: check.words.map((word) => word.text),
                mainLength: check.words[0].text.length,
            };
        });

    let candidates = scored;
    if (settings.avoidTwoLetterWords) {
        const longer = scored.filter((move) => move.mainLength > 2);
        if (longer.length > 0) candidates = longer;
    }

    if (candidates.length === 0) {
        if (bagSize === 0) return { kind: "pass" };
        // Swap the awkward letters; keep the blanks.
        const swap = rack.filter((tile) => tile.letter !== null).slice(0, bagSize);
        return swap.length > 0 ? { kind: "exchange", tileIds: swap.map((tile) => tile.id) } : { kind: "pass" };
    }

    candidates.sort((a, b) => a.points - b.points);
    const [from, to] = settings.pick;
    const first = Math.min(candidates.length - 1, Math.floor(from * candidates.length));
    const last = Math.max(first, Math.min(candidates.length - 1, Math.ceil(to * candidates.length) - 1));
    const choice = candidates[first + Math.floor(random() * (last - first + 1))];
    return { kind: "play", placements: choice.placements, points: choice.points, words: choice.words };
}
