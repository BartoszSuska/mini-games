import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "@/LanguageContext";
import {
    LOWER_IS_BETTER, NICKNAME_PATTERN, ScoreboardError, fetchPlace, fetchTop, formatValue, isBetter,
    saveNickname, savedNickname, scoreboardEnabled, submitScore,
    type ScoreEntry, type ScoreGame,
} from "./scoreboard";
import "./scoreboard.css";

type ScoreSubmitProps = {
    game: ScoreGame;
    variant: string;
    value: number;
    moves?: number | null;
};

type SubmitState =
    | { kind: "idle" }
    | { kind: "sending" }
    | { kind: "sent" }
    | { kind: "error"; rejected: boolean };

// The board as it is now, and where this score would land on it.
type Board = { entries: ScoreEntry[]; place: number } | "error" | null;

const TOP = 10;

// On a result screen: the game's top 10 with this score slotted in at its place (the name
// follows what you type), and sending it to the shared online ranking under a nickname.
function ScoreSubmit({ game, variant, value, moves = null }: ScoreSubmitProps) {
    const { t } = useLanguage();
    const navigate = useNavigate();
    const [nickname, setNickname] = useState(savedNickname);
    const [state, setState] = useState<SubmitState>({ kind: "idle" });
    const [board, setBoard] = useState<Board>(null);
    const enabled = scoreboardEnabled && value > 0;

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        Promise.all([fetchTop(game, variant, TOP), fetchPlace(game, variant, value)])
            .then(([entries, place]) => { if (!cancelled) setBoard({ entries, place }); })
            .catch(() => { if (!cancelled) setBoard("error"); });
        return () => { cancelled = true; };
    }, [enabled, game, variant, value]);

    if (!enabled) return null;

    const name = nickname.trim();
    const valid = NICKNAME_PATTERN.test(name);
    const sent = state.kind === "sent";
    const rankingLink = `/ranking?game=${game}&variant=${encodeURIComponent(variant)}`;

    async function handleSubmit(event: FormEvent) {
        event.preventDefault();
        if (!valid || state.kind === "sending" || sent) return;
        saveNickname(name);
        setState({ kind: "sending" });
        try {
            await submitScore({ game, variant, nickname: name, value, moves });
            setState({ kind: "sent" });
        } catch (error) {
            setState({ kind: "error", rejected: error instanceof ScoreboardError && error.kind === "rejected" });
        }
    }

    // The board with you on it. The ranking keeps each player's best score, so if the name you
    // typed is already there with a better one, that row is yours and this score doesn't show.
    type Row = ScoreEntry & { place: number; you: boolean };
    let rows: Row[] = [];
    let yourPlace: number | null = null;
    let betterAlready: ScoreEntry | null = null;
    if (board && board !== "error") {
        const lower = name.toLowerCase();
        const same = name ? board.entries.find((entry) => entry.nickname.trim().toLowerCase() === lower) : undefined;
        if (same && !isBetter(game, value, same.value)) betterAlready = same;
        const others = board.entries.filter((entry) => entry !== same || betterAlready);
        if (betterAlready) {
            rows = others.map((entry, index) => ({ ...entry, place: index + 1, you: entry === betterAlready }));
            yourPlace = rows.find((row) => row.you)!.place;
        } else {
            // Your old, worse score leaves the list, so everyone below moves up one.
            yourPlace = same ? Math.min(board.place, others.length + 1) : board.place;
            const you: ScoreEntry = { nickname: name || t.scoreboard.you, value, moves, created_at: "" };
            const ordered = [...others];
            if (yourPlace <= TOP) ordered.splice(yourPlace - 1, 0, you);
            rows = ordered.slice(0, TOP).map((entry, index) => ({ ...entry, place: index + 1, you: entry === you }));
        }
    }
    const showMoves = LOWER_IS_BETTER[game];
    const youOutsideTop = yourPlace !== null && yourPlace > TOP && !betterAlready;

    return (
        <form className="score-submit" onSubmit={handleSubmit}>
            {board === null && <p className="score-submit__board-message">{t.scoreboard.loading}</p>}
            {board === "error" && <p className="score-submit__board-message">{t.scoreboard.loadError}</p>}
            {board && board !== "error" && (
                <>
                    <p className="score-submit__place">
                        {betterAlready ? t.scoreboard.betterAlready : sent ? t.scoreboard.sent : t.scoreboard.yourPlace}{" "}
                        <strong>{yourPlace}</strong>
                    </p>
                    <table className="score-board">
                        <tbody>
                            {rows.map((row) => (
                                <tr key={`${row.place}-${row.you ? "you" : row.nickname}`} className={row.you ? "score-board__you" : ""}>
                                    <td className="score-board__place">{row.place}</td>
                                    <td className="score-board__name">
                                        {row.you && !name && !betterAlready ? <em>{row.nickname}</em> : row.nickname}
                                    </td>
                                    <td className="score-board__value">{formatValue(game, row.value)}</td>
                                    {showMoves && <td className="score-board__moves">{row.moves ?? "–"}</td>}
                                </tr>
                            ))}
                            {youOutsideTop && (
                                <>
                                    <tr className="score-board__gap"><td colSpan={showMoves ? 4 : 3}>⋯</td></tr>
                                    <tr className="score-board__you">
                                        <td className="score-board__place">{yourPlace}</td>
                                        <td className="score-board__name">{name || <em>{t.scoreboard.you}</em>}</td>
                                        <td className="score-board__value">{formatValue(game, value)}</td>
                                        {showMoves && <td className="score-board__moves">{moves ?? "–"}</td>}
                                    </tr>
                                </>
                            )}
                        </tbody>
                    </table>
                </>
            )}

            {!sent && (
                <div className="score-submit__row">
                    <input
                        className="score-submit__input"
                        value={nickname}
                        onChange={(event) => setNickname(event.target.value)}
                        placeholder={t.scoreboard.nickname}
                        aria-label={t.scoreboard.nickname}
                        maxLength={16}
                        autoComplete="nickname"
                        enterKeyHint="send"
                    />
                    <button type="submit" className="score-submit__send" disabled={!valid || state.kind === "sending"}>
                        {state.kind === "sending" ? t.scoreboard.sending : t.scoreboard.send}
                    </button>
                </div>
            )}
            {state.kind === "error" ? (
                <p className="score-submit__message score-submit__message--error">
                    {state.rejected ? t.scoreboard.rejected : t.scoreboard.networkError}
                </p>
            ) : !sent ? (
                <p className="score-submit__message">{name && !valid ? t.scoreboard.nicknameHint : " "}</p>
            ) : null}
            <button type="button" className="score-submit__link" onClick={() => navigate(rankingLink)}>
                {t.scoreboard.showRanking}
            </button>
        </form>
    );
}

export default ScoreSubmit;
