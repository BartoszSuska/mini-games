import { useCallback, useEffect, useRef } from "react"

export type WinStats = { seconds: number; moves: number }

// Time and moves of the current card game, for its victory screen and the online ranking.
// The clock starts when the deal animation ends; every change to the game state after that
// (a move, a draw from the stock) counts as one move.
function useWinStats(gameState: unknown, isDealing: boolean, dealId: number) {
    const startRef = useRef<number | null>(null)
    const movesRef = useRef(0)
    const hasGame = gameState !== null

    useEffect(() => {
        if (hasGame && !isDealing) {
            startRef.current = Date.now()
            movesRef.current = 0
        }
    }, [hasGame, isDealing, dealId])

    useEffect(() => {
        if (!isDealing && startRef.current !== null) movesRef.current++
    }, [gameState]) // eslint-disable-line react-hooks/exhaustive-deps

    // Read once, when the game is won.
    return useCallback((): WinStats => ({
        seconds: startRef.current === null ? 0 : Math.max(1, Math.round((Date.now() - startRef.current) / 1000)),
        moves: movesRef.current,
    }), [])
}

export default useWinStats
