import { useNavigate } from "react-router-dom";
import { useLanguage } from "@/LanguageContext";
import ScoreSubmit from "@/scoreboard/ScoreSubmit";
import type { AnimalsDuration } from "../types";

type AnimalsResultModalProps = {
    score: number;
    duration: AnimalsDuration;
    bestScore: number | null;
    isNewRecord: boolean;
    onNewGame: () => void;
};

function AnimalsResultModal({
    score,
    duration,
    bestScore,
    isNewRecord,
    onNewGame,
}: AnimalsResultModalProps) {
    const navigate = useNavigate();
    const { t } = useLanguage();

    return (
        <div className="animals__backdrop">
            <div className="animals__modal">
                <h2>{t.animals.timeUp}</h2>

                <dl className="animals__result-stats">
                    <div className="animals__result-stat">
                        <dt>{t.animals.score}</dt>
                        <dd>{score}</dd>
                    </div>
                </dl>

                {isNewRecord ? (
                    <p className="animals__result-note animals__result-note--record">{t.animals.newRecord}</p>
                ) : bestScore !== null ? (
                    <p className="animals__result-note">
                        {t.animals.best}: {bestScore}
                    </p>
                ) : null}

                <ScoreSubmit game="animals" variant={String(duration)} value={score} />

                <div className="animals__modal-actions">
                    <button onClick={() => navigate("/")}>
                        {t.utils.backToMenu}
                    </button>
                    <button onClick={onNewGame}>
                        {t.utils.newGame}
                    </button>
                </div>
            </div>
        </div>
    );
}

export default AnimalsResultModal;
