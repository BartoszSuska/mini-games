import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useNavigate } from "react-router-dom";
import { useLanguage } from "@/LanguageContext";
import { ANIMAL_IMAGES } from "@/games/animals/animals";
import {
    BOARD_SIZE, clearAndDrop, createBoard, findMatches, isAdjacent, refill, swapBalls,
} from "@/games/animals/game";
import type { AnimalsDuration, AnimalsGameState, Ball, Board, Position } from "@/games/animals/types";
import AnimalsDifficultyModal from "@/games/animals/components/AnimalsDifficultyModal";
import AnimalsResultModal from "@/games/animals/components/AnimalsResultModal";
import useAnimalsLayout from "@/games/animals/hooks/useAnimalsLayout";
import "@/games/animals/animals.css";

// Animation timings (ms). The CSS uses the same values through custom properties.
const SWAP_MS = 200;
const POP_MS = 300;
const FALL_BASE_MS = 160;
const FALL_PER_ROW_MS = 45;
const DEAL_ROW_STAGGER_MS = 45;
const DEAL_COLUMN_STAGGER_MS = 10;
const DEAL_DROP_MS = 520;
const DEAL_MS = (BOARD_SIZE - 1) * DEAL_ROW_STAGGER_MS + (BOARD_SIZE - 1) * DEAL_COLUMN_STAGGER_MS + DEAL_DROP_MS;

const LOW_TIME_MS = 10_000;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const fallMs = (rows: number) => FALL_BASE_MS + rows * FALL_PER_ROW_MS;

const bestKey = (duration: AnimalsDuration) => `mini-games:animals:best-score:${duration}`;

function readBest(duration: AnimalsDuration): number | null {
    const stored = Number(localStorage.getItem(bestKey(duration)));
    return Number.isFinite(stored) && stored > 0 ? stored : null;
}

function formatTime(ms: number): string {
    const totalSeconds = Math.ceil(ms / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

// How many rows each ball fell between two boards (for the fall timing).
function fallDistances(before: Board, after: Board): Map<number, number> {
    const rowsBefore = new Map<number, number>();
    before.forEach((row, rowIndex) => row.forEach((ball) => ball && rowsBefore.set(ball.id, rowIndex)));
    const distances = new Map<number, number>();
    after.forEach((row, rowIndex) => row.forEach((ball) => {
        if (!ball || !rowsBefore.has(ball.id)) return;
        const fell = rowIndex - rowsBefore.get(ball.id)!;
        if (fell > 0) distances.set(ball.id, fell);
    }));
    return distances;
}

function Animals() {
    const navigate = useNavigate();
    const { t } = useLanguage();

    const [game, setGame] = useState<AnimalsGameState | null>(null);
    const [showTimePicker, setShowTimePicker] = useState(true);
    const [selected, setSelected] = useState<Position | null>(null);
    const [popping, setPopping] = useState<Set<number>>(new Set());
    // Rows each existing ball falls, and rows each new ball drops in from above the board.
    const [falling, setFalling] = useState<Map<number, number>>(new Map());
    const [spawned, setSpawned] = useState<Map<number, number>>(new Map());
    const [busy, setBusy] = useState(false);
    const [dealing, setDealing] = useState(false);
    const [dealId, setDealId] = useState(0);
    const [endsAt, setEndsAt] = useState<number | null>(null);
    const [now, setNow] = useState(() => Date.now());
    // Best score for this game's length, as it was when the game started.
    const [previousBest, setPreviousBest] = useState<number | null>(null);

    // Bumped on every new game: a chain still running for the old board stops.
    const runRef = useRef(0);
    // Length of the game being dealt, read when its clock starts.
    const durationRef = useRef<AnimalsDuration>(5);

    const { areaRef, cellSize } = useAnimalsLayout();

    const timeLeft = endsAt === null || !game ? (game ? game.duration * 60_000 : 0) : Math.max(0, endsAt - now);
    const timeUp = endsAt !== null && timeLeft <= 0;

    // The clock starts once the opening drop-in has finished.
    useEffect(() => {
        if (dealId === 0) return;
        const timeout = setTimeout(() => {
            setDealing(false);
            setBusy(false);
            setEndsAt(Date.now() + durationRef.current * 60_000);
            setNow(Date.now());
        }, DEAL_MS);
        return () => clearTimeout(timeout);
    }, [dealId]);

    useEffect(() => {
        if (endsAt === null || timeUp) return;
        const interval = setInterval(() => setNow(Date.now()), 250);
        return () => clearInterval(interval);
    }, [endsAt, timeUp]);

    // Time's up: a chain that is still falling finishes and scores first, then the result shows.
    const finished = timeUp && !busy && !!game;
    const isNewRecord = finished && game.score > 0 && (previousBest === null || game.score > previousBest);

    useEffect(() => {
        if (finished && isNewRecord && game) {
            localStorage.setItem(bestKey(game.duration), String(game.score));
        }
    }, [finished, isNewRecord, game]);

    function startNewGame(duration: AnimalsDuration) {
        runRef.current++;
        durationRef.current = duration;
        setGame({
            board: createBoard(),
            duration,
            score: 0,
            nextId: BOARD_SIZE * BOARD_SIZE + 1,
        });
        setSelected(null);
        setPopping(new Set());
        setFalling(new Map());
        setSpawned(new Map());
        setPreviousBest(readBest(duration));
        setEndsAt(null);
        setBusy(true);
        setDealing(true);
        setDealId((id) => id + 1);
        setShowTimePicker(false);
    }

    // Swap, then pop every group of 3+, let the balls above fall while new animals
    // drop in from the top, and repeat while new groups form.
    async function playSwap(from: Position, to: Position) {
        if (!game) return;
        const swapped = swapBalls(game.board, from, to);
        if (!swapped) return;

        const run = runRef.current;
        let state: AnimalsGameState = { ...game, board: swapped };
        setSelected(null);
        setFalling(new Map());
        setSpawned(new Map());
        setGame(state);
        setBusy(true);
        await wait(SWAP_MS);

        for (;;) {
            if (run !== runRef.current) return;
            const matched = findMatches(state.board);
            if (matched.size === 0) break;

            const poppingIds = new Set<number>();
            for (const cell of matched) {
                const ball = state.board[Math.floor(cell / BOARD_SIZE)][cell % BOARD_SIZE];
                if (ball) poppingIds.add(ball.id);
            }
            setPopping(poppingIds);
            state = { ...state, score: state.score + matched.size };
            setGame(state);
            await wait(POP_MS);
            if (run !== runRef.current) return;

            const dropped = clearAndDrop(state.board, matched);
            const filled = refill(dropped, state.nextId);
            const distances = fallDistances(state.board, filled.board);
            state = { ...state, board: filled.board, nextId: filled.nextId };
            setPopping(new Set());
            setFalling(distances);
            setSpawned(filled.spawned);
            setGame(state);
            const longest = Math.max(0, ...distances.values(), ...filled.spawned.values());
            await wait(fallMs(longest) + 40);
        }

        setBusy(false);
    }

    function handleCellClick(position: Position) {
        if (!game || busy || timeUp || endsAt === null) return;
        const ball = game.board[position.row][position.column];

        if (!selected) {
            if (ball) setSelected(position);
            return;
        }
        if (selected.row === position.row && selected.column === position.column) {
            setSelected(null);
            return;
        }
        if (ball && isAdjacent(selected, position)) {
            void playSwap(selected, position);
            return;
        }
        setSelected(ball ? position : null);
    }

    const balls: { ball: Ball; row: number; column: number }[] = [];
    game?.board.forEach((row, rowIndex) => row.forEach((ball, column) => {
        if (ball) balls.push({ ball, row: rowIndex, column });
    }));
    // Same DOM order every render, so moving balls are never re-inserted mid-animation.
    balls.sort((a, b) => a.ball.id - b.ball.id);

    return (
        <main className="animals">
            <header className="animals__header">
                <button className="animals__back-button" onClick={() => navigate("/")}>
                    {t.utils.backToMenu}
                </button>

                <h2>{t.games.animals}</h2>

                <button className="animals__new-game-button" onClick={() => setShowTimePicker(true)}>
                    {t.utils.newGame}
                </button>
            </header>

            {game && (
                <div className="animals__stats">
                    <span className={`animals__timer ${!timeUp && timeLeft <= LOW_TIME_MS && endsAt !== null ? "animals__timer--low" : ""}`}>
                        {t.animals.time}: <strong>{formatTime(timeLeft)}</strong>
                    </span>
                    <span>
                        {t.animals.score}: <strong>{game.score}</strong>
                    </span>
                </div>
            )}

            <div className="animals__area" ref={areaRef}>
                {game && cellSize > 0 && (
                    <div
                        key={dealId}
                        className={`animals__board ${timeUp ? "animals__board--finished" : ""}`}
                        data-busy={busy || undefined}
                        style={{
                            "--cell": `${cellSize}px`,
                            "--pop-ms": `${POP_MS}ms`,
                            "--deal-drop-ms": `${DEAL_DROP_MS}ms`,
                        } as CSSProperties}
                        onClick={(event) => {
                            if (event.target === event.currentTarget) setSelected(null);
                        }}
                    >
                        {balls.map(({ ball, row, column }) => {
                            const isSelected = !timeUp && selected?.row === row && selected?.column === column;
                            const isNeighbour = !timeUp && !!selected && !isSelected && isAdjacent(selected, { row, column });
                            const fell = falling.get(ball.id);
                            const dropIn = spawned.get(ball.id);
                            const classes = [
                                "animals__ball",
                                isSelected && "animals__ball--selected",
                                isNeighbour && "animals__ball--neighbour",
                                popping.has(ball.id) && "animals__ball--popping",
                                dealing && "animals__ball--entering",
                                dropIn && "animals__ball--spawning",
                            ].filter(Boolean).join(" ");

                            return (
                                <button
                                    key={ball.id}
                                    type="button"
                                    className={classes}
                                    aria-label={ball.kind}
                                    aria-pressed={isSelected}
                                    onClick={() => handleCellClick({ row, column })}
                                    style={{
                                        "--row": row,
                                        "--column": column,
                                        "--move-ms": `${fell ? fallMs(fell) : SWAP_MS}ms`,
                                        "--move-ease": fell ? "cubic-bezier(0.45, 0, 0.9, 0.55)" : "cubic-bezier(0.3, 0.7, 0.4, 1)",
                                        "--spawn-rows": dropIn ?? 0,
                                        "--spawn-ms": `${fallMs(dropIn ?? 0)}ms`,
                                        "--enter-delay": `${(BOARD_SIZE - 1 - row) * DEAL_ROW_STAGGER_MS + column * DEAL_COLUMN_STAGGER_MS}ms`,
                                        "--enter-rows": row + 2,
                                    } as CSSProperties}
                                >
                                    <img src={ANIMAL_IMAGES[ball.kind]} alt="" draggable={false} />
                                </button>
                            );
                        })}
                    </div>
                )}
            </div>

            {finished && (
                <AnimalsResultModal
                    score={game.score}
                    duration={game.duration}
                    bestScore={isNewRecord ? game.score : previousBest}
                    isNewRecord={isNewRecord}
                    onNewGame={() => setShowTimePicker(true)}
                />
            )}

            {showTimePicker && <AnimalsDifficultyModal onSelect={startNewGame} />}
        </main>
    );
}

export default Animals;
