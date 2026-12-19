export type Tile = {
    id: number;
    // null for a blank tile.
    letter: string | null;
};

// A tile on the board. A blank shows the letter the player chose for it.
export type BoardTile = {
    id: number;
    letter: string;
    blank: boolean;
};

export type Board = (BoardTile | null)[][];

export type Position = { row: number; column: number };

// A tile from the rack put on the board during the current turn.
export type Placement = Position & {
    tileId: number;
    letter: string;
    blank: boolean;
};

export type Bonus = "L2" | "L3" | "W2" | "W3" | "start";

export type Word = {
    text: string;
    cells: Position[];
    points: number;
};

export type Player = "you" | "ai";

export type AiLevel = "easy" | "normal" | "hard";

export type MoveRecord = {
    by: Player;
    kind: "play" | "exchange" | "pass";
    words: string[];
    points: number;
    cells: Position[];
};

export type GameEnd = {
    // "out": someone used their last tile with the bag empty; "passes": four turns in a row
    // without points; "ended": you finished the game.
    reason: "out" | "passes" | "ended";
    // Points added (+) or taken off (−) for the tiles left on the racks.
    adjustments: Record<Player, number>;
    winner: Player | "draw";
};

export type LiterkiGameState = {
    board: Board;
    bag: Tile[];
    level: AiLevel;
    racks: Record<Player, Tile[]>;
    scores: Record<Player, number>;
    turn: Player;
    turns: number;
    // Turns in a row that scored nothing (passes and exchanges).
    scorelessTurns: number;
    lastMove: MoveRecord | null;
    finished: GameEnd | null;
};

export type PlacementProblem =
    | "empty"
    | "notInLine"
    | "gap"
    | "notConnected"
    | "mustCoverStart"
    | "tooShort";

export type PlacementCheck =
    | { ok: true; words: Word[]; points: number; allTilesBonus: boolean }
    | { ok: false; problem: PlacementProblem };
