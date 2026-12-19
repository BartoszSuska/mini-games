import { useState } from "react"
import { useNavigate } from "react-router-dom"
import ScoreSubmit from "@/scoreboard/ScoreSubmit"
import { formatDuration } from "@/scoreboard/scoreboard"
import type { WinStats } from "@/games/common/hooks/useWinStats"
import type { SpiderDifficulty } from "../types"
import { useLanguage } from "@/LanguageContext";

type SpiderVictoryModalProps = {
    onNewGame: () => void
    difficulty: SpiderDifficulty
    // Read once, when the game is won.
    getStats: () => WinStats
}

function SpiderVictoryModal({
    onNewGame,
    difficulty,
    getStats,
}: SpiderVictoryModalProps) {
    const [stats] = useState(getStats)
    const navigate = useNavigate()

    const {t} = useLanguage()

    function handleBackToMenu(){
        navigate("/")
    }
    return (
        <div className="spider__victory-backdrop">
            <div className="spider__victory-modal">
                <h2>{t.utils.victory}</h2>
                <p className="victory-stats">
                    <span>{t.scoreboard.yourTime}: <strong>{formatDuration(stats.seconds)}</strong></span>
                    <span>{t.scoreboard.yourMoves}: <strong>{stats.moves}</strong></span>
                </p>
                <ScoreSubmit game="spider" variant={difficulty} value={stats.seconds} moves={stats.moves} />
                <div className="spider__victory-actions">
                    <button onClick={handleBackToMenu}>
                        {t.utils.backToMenu}
                    </button>
                    <button onClick={onNewGame}>
                        {t.utils.newGame}
                    </button>
                </div>
            </div>
        </div>
    )
}

export default SpiderVictoryModal