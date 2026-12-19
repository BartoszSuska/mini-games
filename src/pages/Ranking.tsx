import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useLanguage } from "@/LanguageContext";
import {
    LOWER_IS_BETTER, VARIANTS, fetchTop, formatValue, savedNickname, scoreboardEnabled,
    type ScoreEntry, type ScoreGame,
} from "@/scoreboard/scoreboard";
import "@/scoreboard/scoreboard.css";

const GAMES: ScoreGame[] = ["solitaire", "spider", "animals", "literki"];

type Board =
    | { key: string; state: "done"; entries: ScoreEntry[] }
    | { key: string; state: "error" };

// Top 10 of every game and difficulty, shared by everyone who plays the site.
function Ranking() {
    const navigate = useNavigate();
    const { t, language } = useLanguage();
    const [params, setParams] = useSearchParams();

    const game = (GAMES.includes(params.get("game") as ScoreGame) ? params.get("game") : "literki") as ScoreGame;
    const variant = VARIANTS[game].includes(params.get("variant") ?? "") ? params.get("variant")! : VARIANTS[game][0];
    const key = `${game}/${variant}`;

    const [board, setBoard] = useState<Board | null>(null);
    const me = savedNickname().trim().toLowerCase();

    useEffect(() => {
        if (!scoreboardEnabled) return;
        let cancelled = false;
        fetchTop(game, variant)
            .then((entries) => { if (!cancelled) setBoard({ key, state: "done", entries }); })
            .catch(() => { if (!cancelled) setBoard({ key, state: "error" }); });
        return () => { cancelled = true; };
    }, [game, variant, key]);

    const current = board?.key === key ? board : null;

    const variantLabel = (value: string): string => {
        switch (game) {
            case "solitaire": return value === "easy" ? `${t.utils.easy} (${t.utils.drawOne})` : `${t.utils.hard} (${t.utils.drawThree})`;
            case "spider": return value === "one-suit" ? t.utils.oneColor : value === "two-suit" ? t.utils.twoColors : t.utils.fourColors;
            case "animals": return `${value} ${t.scoreboard.minutes}`;
            case "literki": return t.literki.levels[value as "easy" | "normal" | "hard"];
        }
    };

    const showMoves = LOWER_IS_BETTER[game];
    const dateFormat = new Intl.DateTimeFormat(language === "pl" ? "pl-PL" : "en-GB", { day: "numeric", month: "short", year: "numeric" });

    let body;
    if (!scoreboardEnabled) {
        body = <p className="ranking__message">{t.scoreboard.notConfigured}</p>;
    } else if (!current) {
        body = <p className="ranking__message">{t.scoreboard.loading}</p>;
    } else if (current.state === "error") {
        body = <p className="ranking__message">{t.scoreboard.loadError}</p>;
    } else if (current.entries.length === 0) {
        body = <p className="ranking__message">{t.scoreboard.empty}</p>;
    } else {
        body = (
            <table className="ranking__table">
                <thead>
                    <tr>
                        <th>{t.scoreboard.place}</th>
                        <th>{t.scoreboard.player}</th>
                        <th className="ranking__number">{showMoves ? t.scoreboard.time : t.scoreboard.score}</th>
                        {showMoves && <th className="ranking__number">{t.scoreboard.moves}</th>}
                        <th className="ranking__date">{t.scoreboard.date}</th>
                    </tr>
                </thead>
                <tbody>
                    {current.entries.map((entry, index) => (
                        <tr
                            key={`${entry.nickname}-${index}`}
                            className={[
                                index < 3 && "ranking__row--top",
                                entry.nickname.trim().toLowerCase() === me && "ranking__row--you",
                            ].filter(Boolean).join(" ")}
                        >
                            <td className="ranking__place">{index + 1}</td>
                            <td className="ranking__nickname">{entry.nickname}</td>
                            <td className="ranking__number"><strong>{formatValue(game, entry.value)}</strong></td>
                            {showMoves && <td className="ranking__number">{entry.moves ?? "–"}</td>}
                            <td className="ranking__date">{dateFormat.format(new Date(entry.created_at))}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        );
    }

    return (
        <main className="ranking">
            <header className="ranking__header">
                <button onClick={() => navigate("/")}>{t.utils.backToMenu}</button>
                <h2>{t.scoreboard.title}</h2>
                <span className="ranking__header-spacer" />
            </header>

            <nav className="ranking__tabs">
                {GAMES.map((name) => (
                    <button
                        key={name}
                        type="button"
                        className={`ranking__tab ${name === game ? "ranking__tab--active" : ""}`}
                        onClick={() => setParams({ game: name }, { replace: true })}
                    >
                        {t.games[name]}
                    </button>
                ))}
            </nav>

            <div className="ranking__variants">
                {VARIANTS[game].map((name) => (
                    <button
                        key={name}
                        type="button"
                        className={`ranking__variant ${name === variant ? "ranking__variant--active" : ""}`}
                        onClick={() => setParams({ game, variant: name }, { replace: true })}
                    >
                        {variantLabel(name)}
                    </button>
                ))}
            </div>

            <section className="ranking__card">{body}</section>
        </main>
    );
}

export default Ranking;
