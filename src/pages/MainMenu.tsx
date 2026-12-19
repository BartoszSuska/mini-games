import { useNavigate } from "react-router-dom";
import { useLanguage } from "../LanguageContext";
import "../MainMenu.css";
import { scoreboardEnabled } from "@/scoreboard/scoreboard";

// A tiny crossword for the Literki card: DZIK across, LITR down, sharing the I.
const LITERKI_TILES = [
    { file: "D", row: 2, column: 1 },
    { file: "Z", row: 2, column: 2 },
    { file: "I", row: 2, column: 3 },
    { file: "K", row: 2, column: 4 },
    { file: "L", row: 1, column: 3 },
    { file: "T", row: 3, column: 3 },
    { file: "R", row: 4, column: 3 },
];

function MainMenu() {
    const navigate = useNavigate();
    const { t } = useLanguage();

    return (
        <main className="main-menu">
            <h1 className="main-menu__title">
                {t.mainMenu.title}
            </h1>

            {scoreboardEnabled && (
                <button className="main-menu__ranking-button" onClick={() => navigate("/ranking")}>
                    🏆 {t.scoreboard.title}
                </button>
            )}

            <div className="main-menu__grid">
                <button
                    className="main-menu__game-card main-menu__game-card--solitaire"
                    onClick={() => navigate("/solitaire")}
                >
                    <div className="main-menu__game-image main-menu__game-image--solitaire">
                      <img
                          className="main-menu__solitaire-card main-menu__solitaire-card--back"
                          src="/mini-games/cards/card_back.png"
                          alt=""
                      />

                      <img
                          className="main-menu__solitaire-card main-menu__solitaire-card--ace"
                          src="/mini-games/cards/card_spades_A.png"
                          alt=""
                      />
                    </div>

                    <span className="main-menu__game-title">
                        {t.games.solitaire}
                    </span>
                </button>

                <button
                    className="main-menu__game-card main-menu__game-card--spider"
                    onClick={() => navigate("/spider")}
                >
                    <div className="main-menu__game-image main-menu__game-image--spider">
                        <img
                            src="/mini-games/other/card_back_spider.png"
                            alt=""
                        />
                    </div>

                    <span className="main-menu__game-title">
                        {t.games.spider}
                    </span>
                </button>

                <button
                    className="main-menu__game-card main-menu__game-card--animals"
                    onClick={() => navigate("/animals")}
                >
                    <div className="main-menu__game-image main-menu__game-image--animals">
                        {["panda", "giraffe", "slice09_09", "slice08_08", "parrot"].map((name) => (
                            <img
                                key={name}
                                className="main-menu__animal"
                                src={`/mini-games/animals/${name}.png`}
                                alt=""
                            />
                        ))}
                    </div>

                    <span className="main-menu__game-title">
                        {t.games.animals}
                    </span>
                </button>
                <button
                    className="main-menu__game-card main-menu__game-card--literki"
                    onClick={() => navigate("/literki")}
                >
                    <div className="main-menu__game-image main-menu__game-image--literki">
                        {LITERKI_TILES.map(({ file, row, column }) => (
                            <img
                                key={`${row}-${column}`}
                                className="main-menu__letter"
                                src={`/mini-games/letters/letter_${file}.png`}
                                style={{ gridRow: row, gridColumn: column }}
                                alt=""
                            />
                        ))}
                    </div>

                    <span className="main-menu__game-title">
                        {t.games.literki}
                    </span>
                </button>
            </div>
        </main>
    );
}

export default MainMenu;