// Shared online scoreboards, stored in Supabase (table "scores", view "leaderboard").
// Talks to Supabase's REST API directly, so no extra library is needed.
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./config";

export type ScoreGame = "solitaire" | "spider" | "animals" | "literki";

export type ScoreEntry = {
    nickname: string;
    value: number;
    moves: number | null;
    created_at: string;
};

export type NewScore = {
    game: ScoreGame;
    variant: string;
    nickname: string;
    value: number;
    moves?: number | null;
};

// Card games rank the fastest win; the others the most points.
export const LOWER_IS_BETTER: Record<ScoreGame, boolean> = {
    solitaire: true,
    spider: true,
    animals: false,
    literki: false,
};

export const VARIANTS: Record<ScoreGame, string[]> = {
    solitaire: ["easy", "hard"],
    spider: ["one-suit", "two-suit", "four-suit"],
    animals: ["5", "10", "15"],
    literki: ["easy", "normal", "hard"],
};

export const scoreboardEnabled = SUPABASE_URL !== "" && SUPABASE_PUBLISHABLE_KEY !== "";

const NICKNAME_KEY = "mini-games:nickname";
export const NICKNAME_PATTERN = /^[A-Za-z0-9ĄĆĘŁŃÓŚŹŻąćęłńóśźż _.-]{2,16}$/;

export function savedNickname(): string {
    return localStorage.getItem(NICKNAME_KEY) ?? "";
}

export function saveNickname(nickname: string) {
    localStorage.setItem(NICKNAME_KEY, nickname);
}

const headers = (extra: Record<string, string> = {}) => ({
    apikey: SUPABASE_PUBLISHABLE_KEY,
    ...extra,
});

const restUrl = (path: string) => `${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/${path}`;

export class ScoreboardError extends Error {
    // "rejected": the database refused the score (nickname or value not allowed, or too fast).
    kind: "rejected" | "network";

    constructor(kind: "rejected" | "network", message: string) {
        super(message);
        this.kind = kind;
    }
}

export async function submitScore(score: NewScore): Promise<void> {
    let response: Response;
    try {
        response = await fetch(restUrl("scores"), {
            method: "POST",
            headers: headers({ "Content-Type": "application/json", Prefer: "return=minimal" }),
            body: JSON.stringify({ ...score, nickname: score.nickname.trim(), moves: score.moves ?? null }),
        });
    } catch (error) {
        throw new ScoreboardError("network", String(error));
    }
    if (!response.ok) {
        const kind = response.status >= 400 && response.status < 500 ? "rejected" : "network";
        throw new ScoreboardError(kind, await response.text().catch(() => String(response.status)));
    }
}

// The best score of each player on one board, best first.
export async function fetchTop(game: ScoreGame, variant: string, limit = 10): Promise<ScoreEntry[]> {
    const order = LOWER_IS_BETTER[game] ? "value.asc" : "value.desc";
    const query = new URLSearchParams({
        select: "nickname,value,moves,created_at",
        game: `eq.${game}`,
        variant: `eq.${variant}`,
        order: `${order},created_at.asc`,
        limit: String(limit),
    });
    const response = await fetch(restUrl(`leaderboard?${query}`), { headers: headers() });
    if (!response.ok) throw new ScoreboardError("network", String(response.status));
    return response.json();
}

// True when score a ranks above score b (an equal score sent earlier stays ahead).
export function isBetter(game: ScoreGame, a: number, b: number): boolean {
    return LOWER_IS_BETTER[game] ? a < b : a > b;
}

// Place a new score would take on the board (1 = best). Players with the same score are
// already on the board, so they stay ahead of it.
export async function fetchPlace(game: ScoreGame, variant: string, value: number): Promise<number> {
    const query = new URLSearchParams({
        select: "value",
        game: `eq.${game}`,
        variant: `eq.${variant}`,
        value: `${LOWER_IS_BETTER[game] ? "lte" : "gte"}.${value}`,
        limit: "1",
    });
    const response = await fetch(restUrl(`leaderboard?${query}`), {
        headers: headers({ Prefer: "count=exact" }),
    });
    if (!response.ok) throw new ScoreboardError("network", String(response.status));
    // Content-Range: 0-0/<total>
    const total = Number(response.headers.get("Content-Range")?.split("/")[1] ?? "0");
    return (Number.isFinite(total) ? total : 0) + 1;
}

export function formatDuration(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const rest = String(seconds % 60).padStart(2, "0");
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}

export function formatValue(game: ScoreGame, value: number): string {
    return LOWER_IS_BETTER[game] ? formatDuration(value) : String(value);
}
