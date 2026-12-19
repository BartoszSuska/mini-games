import { shuffleDeck } from "@/games/common/deckUtils";
import { BLANK_COUNT, LETTER_COUNTS, LETTER_POINTS } from "./tiles";
import type {
    AiLevel, Board, Bonus, GameEnd, LiterkiGameState, Placement, PlacementCheck, Player, Position, Tile, Word,
} from "./types";

export const BOARD_SIZE = 13;
export const RACK_SIZE = 7;
export const CENTER = Math.floor(BOARD_SIZE / 2);
// Extra points for using all seven tiles in one move.
export const ALL_TILES_BONUS = 50;

// Bonus squares for one corner (rows/columns 0..6, the centre at [6][6]); the board is that
// corner mirrored both ways. The pattern is also symmetric along the diagonal.
const CORNER: (Bonus | null)[][] = (() => {
    const map = [
        "W3 .. .. .. L3 .. ..",
        ".. W2 .. .. .. L2 ..",
        ".. .. W2 .. .. .. L2",
        ".. .. .. L2 .. .. ..",
        "L3 .. .. .. W2 .. ..",
        ".. L2 .. .. .. L3 ..",
        ".. .. L2 .. .. .. ST",
    ];
    return map.map((line) => line.split(" ").map((code) =>
        code === ".." ? null : code === "ST" ? "start" : (code as Bonus)));
})();

export function bonusAt(row: number, column: number): Bonus | null {
    const r = row <= CENTER ? row : BOARD_SIZE - 1 - row;
    const c = column <= CENTER ? column : BOARD_SIZE - 1 - column;
    return CORNER[r][c];
}

export function createBag(random: () => number = Math.random): Tile[] {
    const tiles: Tile[] = [];
    let id = 1;
    for (const [letter, count] of Object.entries(LETTER_COUNTS)) {
        for (let i = 0; i < count; i++) tiles.push({ id: id++, letter });
    }
    for (let i = 0; i < BLANK_COUNT; i++) tiles.push({ id: id++, letter: null });
    return shuffleDeck(tiles, random);
}

export function emptyBoard(): Board {
    return Array.from({ length: BOARD_SIZE }, () => Array<null>(BOARD_SIZE).fill(null));
}

// You against the computer; you move first.
export function createGame(level: AiLevel, random: () => number = Math.random): LiterkiGameState {
    const bag = createBag(random);
    return {
        board: emptyBoard(),
        bag: bag.slice(RACK_SIZE * 2),
        level,
        racks: { you: bag.slice(0, RACK_SIZE), ai: bag.slice(RACK_SIZE, RACK_SIZE * 2) },
        scores: { you: 0, ai: 0 },
        turn: "you",
        turns: 0,
        scorelessTurns: 0,
        lastMove: null,
        finished: null,
    };
}

export const otherPlayer = (player: Player): Player => (player === "you" ? "ai" : "you");

// Turns in a row without points (both players passing or exchanging) that end the game.
export const SCORELESS_TURNS_TO_END = 4;

export function tilePoints(tile: { letter: string | null; blank?: boolean }): number {
    if (tile.blank || tile.letter === null) return 0;
    return LETTER_POINTS[tile.letter] ?? 0;
}

function isBoardEmpty(board: Board): boolean {
    return board.every((row) => row.every((cell) => cell === null));
}

const inside = (row: number, column: number) =>
    row >= 0 && row < BOARD_SIZE && column >= 0 && column < BOARD_SIZE;

// Checks a move and works out the words it makes and their points (dictionary not checked here).
export function checkPlacement(board: Board, placements: Placement[]): PlacementCheck {
    if (placements.length === 0) return { ok: false, problem: "empty" };

    const placed = new Map<string, Placement>();
    for (const p of placements) placed.set(`${p.row},${p.column}`, p);
    const letterAt = (row: number, column: number) =>
        board[row]?.[column] ?? placed.get(`${row},${column}`) ?? null;

    const rows = new Set(placements.map((p) => p.row));
    const columns = new Set(placements.map((p) => p.column));
    if (rows.size > 1 && columns.size > 1) return { ok: false, problem: "notInLine" };

    // Main direction: along the line of the tiles; for one tile, whichever way it touches others.
    let horizontal = rows.size === 1;
    if (placements.length === 1) {
        const { row, column } = placements[0];
        const touchesSideways = !!letterAt(row, column - 1) || !!letterAt(row, column + 1);
        horizontal = touchesSideways || !(letterAt(row - 1, column) || letterAt(row + 1, column));
    }

    // No holes between the first and last new tile.
    const sorted = [...placements].sort((a, b) => horizontal ? a.column - b.column : a.row - b.row);
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    if (horizontal) {
        for (let c = first.column; c <= last.column; c++) {
            if (!letterAt(first.row, c)) return { ok: false, problem: "gap" };
        }
    } else {
        for (let r = first.row; r <= last.row; r++) {
            if (!letterAt(r, first.column)) return { ok: false, problem: "gap" };
        }
    }

    const firstMove = isBoardEmpty(board);
    if (firstMove) {
        if (!placed.has(`${CENTER},${CENTER}`)) return { ok: false, problem: "mustCoverStart" };
        if (placements.length < 2) return { ok: false, problem: "tooShort" };
    } else {
        const touches = placements.some(({ row, column }) =>
            [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dr, dc]) => !!board[row + dr]?.[column + dc]));
        if (!touches) return { ok: false, problem: "notConnected" };
    }

    // The whole run of letters through (row, column) in one direction.
    const wordThrough = (row: number, column: number, across: boolean): Word | null => {
        const dr = across ? 0 : 1;
        const dc = across ? 1 : 0;
        let r = row;
        let c = column;
        while (inside(r - dr, c - dc) && letterAt(r - dr, c - dc)) { r -= dr; c -= dc; }
        const cells: Position[] = [];
        let text = "";
        let sum = 0;
        let wordMultiplier = 1;
        while (inside(r, c) && letterAt(r, c)) {
            const tile = letterAt(r, c)!;
            const isNew = placed.has(`${r},${c}`);
            const bonus = isNew ? bonusAt(r, c) : null;
            const value = tilePoints(tile);
            sum += value * (bonus === "L2" ? 2 : bonus === "L3" ? 3 : 1);
            if (bonus === "W2" || bonus === "start") wordMultiplier *= 2;
            if (bonus === "W3") wordMultiplier *= 3;
            text += tile.letter;
            cells.push({ row: r, column: c });
            r += dr; c += dc;
        }
        if (cells.length < 2) return null;
        return { text, cells, points: sum * wordMultiplier };
    };

    const words: Word[] = [];
    const main = wordThrough(first.row, first.column, horizontal);
    if (main) words.push(main);
    for (const p of placements) {
        const cross = wordThrough(p.row, p.column, !horizontal);
        if (cross) words.push(cross);
    }
    if (words.length === 0) return { ok: false, problem: "tooShort" };

    const allTilesBonus = placements.length === RACK_SIZE;
    const points = words.reduce((total, word) => total + word.points, 0) + (allTilesBonus ? ALL_TILES_BONUS : 0);
    return { ok: true, words, points, allTilesBonus };
}

const rackPoints = (rack: Tile[]) => rack.reduce((total, tile) => total + tilePoints(tile), 0);

function endGame(state: LiterkiGameState, reason: GameEnd["reason"], finisher?: Player): LiterkiGameState {
    const left = { you: rackPoints(state.racks.you), ai: rackPoints(state.racks.ai) };
    const adjustments: Record<Player, number> =
        reason === "out" && finisher
            // Whoever used up their tiles gets the points of the other player's tiles.
            ? { [finisher]: left[otherPlayer(finisher)], [otherPlayer(finisher)]: -left[otherPlayer(finisher)] } as Record<Player, number>
            : { you: -left.you, ai: -left.ai };
    const scores = {
        you: Math.max(0, state.scores.you + adjustments.you),
        ai: Math.max(0, state.scores.ai + adjustments.ai),
    };
    const winner = scores.you === scores.ai ? "draw" : scores.you > scores.ai ? "you" : "ai";
    return { ...state, scores, finished: { reason, adjustments, winner } };
}

// Puts the current player's move on the board, scores it, refills their rack and passes the
// turn. The move must have passed checkPlacement and the dictionary check.
export function playMove(state: LiterkiGameState, placements: Placement[]): LiterkiGameState {
    const check = checkPlacement(state.board, placements);
    if (!check.ok || state.finished) return state;
    const player = state.turn;

    const board = state.board.map((row) => [...row]);
    for (const p of placements) {
        board[p.row][p.column] = { id: p.tileId, letter: p.letter, blank: p.blank };
    }
    const used = new Set(placements.map((p) => p.tileId));
    const kept = state.racks[player].filter((tile) => !used.has(tile.id));
    const drawn = state.bag.slice(0, RACK_SIZE - kept.length);
    const bag = state.bag.slice(drawn.length);
    const rack = [...kept, ...drawn];

    const next: LiterkiGameState = {
        ...state,
        board,
        bag,
        racks: { ...state.racks, [player]: rack },
        scores: { ...state.scores, [player]: state.scores[player] + check.points },
        turn: otherPlayer(player),
        turns: state.turns + 1,
        scorelessTurns: 0,
        lastMove: {
            by: player,
            kind: "play",
            words: check.words.map((word) => word.text),
            points: check.points,
            cells: placements.map(({ row, column }) => ({ row, column })),
        },
    };
    return rack.length === 0 ? endGame(next, "out", player) : next;
}

function scoreless(state: LiterkiGameState, next: LiterkiGameState): LiterkiGameState {
    const scorelessTurns = state.scorelessTurns + 1;
    const result = { ...next, turn: otherPlayer(state.turn), turns: state.turns + 1, scorelessTurns };
    return scorelessTurns >= SCORELESS_TURNS_TO_END ? endGame(result, "passes") : result;
}

const noMove = (by: Player, kind: "exchange" | "pass") => ({ by, kind, words: [], points: 0, cells: [] });

// The current player swaps the chosen tiles for new ones from the bag. Uses up their turn.
export function exchangeTiles(
    state: LiterkiGameState,
    tileIds: number[],
    random: () => number = Math.random,
): LiterkiGameState {
    const player = state.turn;
    const chosen = new Set(tileIds);
    if (state.finished || chosen.size === 0 || chosen.size > state.bag.length) return state;
    const returned = state.racks[player].filter((tile) => chosen.has(tile.id));
    const kept = state.racks[player].filter((tile) => !chosen.has(tile.id));
    const drawn = state.bag.slice(0, returned.length);
    const bag = shuffleDeck([...state.bag.slice(returned.length), ...returned], random);
    return scoreless(state, {
        ...state,
        bag,
        racks: { ...state.racks, [player]: [...kept, ...drawn] },
        lastMove: noMove(player, "exchange"),
    });
}

// The current player gives up their turn.
export function passTurn(state: LiterkiGameState): LiterkiGameState {
    if (state.finished) return state;
    return scoreless(state, { ...state, lastMove: noMove(state.turn, "pass") });
}

// You end the game: both players lose the points of the tiles left on their racks.
export function finishGame(state: LiterkiGameState): LiterkiGameState {
    return state.finished ? state : endGame(state, "ended");
}
