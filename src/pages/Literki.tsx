import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { DragDropProvider, DragOverlay, useDroppable } from "@dnd-kit/react";
import { useLanguage } from "@/LanguageContext";
import { cardDragSensors } from "@/games/common/dndSensors";
import { shuffleDeck } from "@/games/common/deckUtils";
import {
    ALL_TILES_BONUS, BOARD_SIZE, CENTER, bonusAt, checkPlacement, createGame, exchangeTiles,
    finishGame, passTurn, playMove,
} from "@/games/literki/game";
import { checkWords, preloadLetters } from "@/games/literki/dictionary";
import type { AiDecision } from "@/games/literki/ai";
import type { AiRequest, AiResponse } from "@/games/literki/aiWorker";
import type { AiLevel, Bonus, LiterkiGameState, Placement } from "@/games/literki/types";
import { DraggableTile, TileFace } from "@/games/literki/components/LiterkiTile";
import {
    BlankPickerModal, ConfirmModal, ExchangeModal, LevelPickerModal, ResultModal,
} from "@/games/literki/components/LiterkiModals";
import useLiterkiLayout from "@/games/literki/hooks/useLiterkiLayout";
import "@/games/literki/literki.css";

const SAVE_KEY = "mini-games:literki:game";
const bestKey = (level: AiLevel) => `mini-games:literki:best-score:${level}`;
// The computer takes at least this long, so its move doesn't appear the instant yours lands.
const AI_MIN_THINK_MS = 900;

function readBest(level: AiLevel): number | null {
    const stored = Number(localStorage.getItem(bestKey(level)));
    return Number.isFinite(stored) && stored > 0 ? stored : null;
}

// The game in progress survives a page refresh.
function loadSavedGame(): LiterkiGameState | null {
    try {
        const saved = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "null") as LiterkiGameState | null;
        if (saved && saved.racks && saved.scores && saved.level && Array.isArray(saved.board) && saved.board.length === BOARD_SIZE) {
            return saved;
        }
    } catch {
        // A broken save starts a new game.
    }
    return null;
}

function applyDecision(state: LiterkiGameState, decision: AiDecision): LiterkiGameState {
    if (decision.kind === "play") return playMove(state, decision.placements);
    if (decision.kind === "exchange") return exchangeTiles(state, decision.tileIds);
    return passTurn(state);
}

type WordResults =
    | { key: string; state: "done"; valid: Map<string, boolean> }
    | { key: string; state: "error" };

type ModalState =
    | { kind: "blank"; tileId: number; row: number; column: number }
    | { kind: "exchange" }
    | { kind: "pass" }
    | { kind: "finish" }
    | { kind: "newGame" }
    | { kind: "level" }
    | null;

const cellKey = (row: number, column: number) => `${row},${column}`;

function BoardCell({
    row, column, bonus, bonusLabel, highlighted, onClick, children,
}: {
    row: number;
    column: number;
    bonus: Bonus | null;
    bonusLabel: string;
    highlighted: "you" | "ai" | null;
    onClick: () => void;
    children?: ReactNode;
}) {
    const { ref, isDropTarget } = useDroppable({ id: `cell-${row}-${column}` });
    return (
        <div
            ref={ref}
            className={[
                "literki__cell",
                bonus && `literki__cell--${bonus}`,
                isDropTarget && !children && "literki__cell--drop",
                highlighted && `literki__cell--last literki__cell--last-${highlighted}`,
            ].filter(Boolean).join(" ")}
            onClick={onClick}
        >
            {children ?? (bonus && <span className="literki__bonus">{bonus === "start" ? "★" : bonusLabel}</span>)}
        </div>
    );
}

function RackArea({ children }: { children: ReactNode }) {
    const { ref, isDropTarget } = useDroppable({ id: "rack" });
    return (
        <div ref={ref} className={`literki__rack ${isDropTarget ? "literki__rack--drop" : ""}`}>
            {children}
        </div>
    );
}

function Literki() {
    const navigate = useNavigate();
    const { t } = useLanguage();

    const [game, setGame] = useState<LiterkiGameState | null>(loadSavedGame);
    const [placements, setPlacements] = useState<Placement[]>([]);
    const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
    const [modal, setModal] = useState<ModalState>(() => (game ? null : { kind: "level" }));
    const [results, setResults] = useState<WordResults | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [activeDragId, setActiveDragId] = useState<number | null>(null);
    // Best score at this level as it was when the game started.
    const [previousBest, setPreviousBest] = useState<number | null>(() => (game ? readBest(game.level) : null));
    const [gameId, setGameId] = useState(0);
    const [aiFailed, setAiFailed] = useState(false);
    const [aiAttempt, setAiAttempt] = useState(0);

    const workerRef = useRef<Worker | null>(null);
    const requestIdRef = useRef(0);

    const { areaRef, cellSize, rackTileSize } = useLiterkiLayout(game !== null);

    useEffect(() => {
        if (game) localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    }, [game]);

    useEffect(() => () => workerRef.current?.terminate(), []);

    const finished = !!game?.finished;
    const yourTurn = !!game && !finished && game.turn === "you";
    const aiThinking = !!game && !finished && game.turn === "ai";
    const yourScore = game?.scores.you ?? 0;
    const isNewRecord = finished && yourScore > 0 && (previousBest === null || yourScore > previousBest);

    useEffect(() => {
        if (finished && isNewRecord && game) localStorage.setItem(bestKey(game.level), String(game.scores.you));
    }, [finished, isNewRecord, game]);

    // The computer's turn: ask the worker for a move, then play it.
    useEffect(() => {
        if (!game || game.finished || game.turn !== "ai") return;
        workerRef.current ??= new Worker(new URL("../games/literki/aiWorker.ts", import.meta.url), { type: "module" });
        const worker = workerRef.current;
        const id = ++requestIdRef.current;
        const requested = game;
        const startedAt = Date.now();
        let timeout: ReturnType<typeof setTimeout> | undefined;

        const onMessage = (event: MessageEvent<AiResponse>) => {
            if (event.data.id !== id) return;
            worker.removeEventListener("message", onMessage);
            const response = event.data;
            if ("error" in response) {
                setAiFailed(true);
                return;
            }
            timeout = setTimeout(() => {
                setGame((current) => (current === requested ? applyDecision(current, response.decision) : current));
            }, Math.max(0, AI_MIN_THINK_MS - (Date.now() - startedAt)));
        };
        worker.addEventListener("message", onMessage);
        worker.postMessage({
            id, board: game.board, rack: game.racks.ai, bagSize: game.bag.length, level: game.level,
        } satisfies AiRequest);

        return () => {
            worker.removeEventListener("message", onMessage);
            clearTimeout(timeout);
        };
    }, [game, aiAttempt]);

    // Fetch the word lists for your letters early, so checking a move is quick.
    useEffect(() => {
        if (game) preloadLetters(game.racks.you.flatMap((tile) => (tile.letter ? [tile.letter] : [])));
    }, [game]);

    const placedById = useMemo(() => new Map(placements.map((p) => [p.tileId, p])), [placements]);
    const placedByCell = useMemo(() => new Map(placements.map((p) => [cellKey(p.row, p.column), p])), [placements]);
    const rack = game?.racks.you ?? [];
    const rackTiles = rack.filter((tile) => !placedById.has(tile.id));
    const lastCells = useMemo(
        () => new Set((game?.lastMove?.cells ?? []).map((c) => cellKey(c.row, c.column))),
        [game?.lastMove],
    );

    const board = game?.board;
    const check = useMemo(() => (board ? checkPlacement(board, placements) : null), [board, placements]);
    const wordsKey = check?.ok ? check.words.map((word) => word.text).join(",") : "";

    // Look your words up in the dictionary whenever your move changes.
    useEffect(() => {
        if (!check?.ok) return;
        let cancelled = false;
        const key = wordsKey;
        checkWords(check.words.map((word) => word.text))
            .then((valid) => { if (!cancelled) setResults({ key, state: "done", valid }); })
            .catch(() => { if (!cancelled) setResults({ key, state: "error" }); });
        return () => { cancelled = true; };
    }, [check, wordsKey, attempt]);

    const current = results && check?.ok && results.key === wordsKey ? results : null;
    const allWordsValid = !!current && current.state === "done" && [...current.valid.values()].every(Boolean);
    const canPlay = yourTurn && !!check?.ok && allWordsValid;

    function startNewGame(level: AiLevel) {
        workerRef.current?.terminate();
        workerRef.current = null;
        setGame(createGame(level));
        setPlacements([]);
        setSelectedTileId(null);
        setResults(null);
        setAiFailed(false);
        setPreviousBest(readBest(level));
        setModal(null);
        setGameId((id) => id + 1);
    }

    function requestNewGame() {
        if (game && !finished && (game.turns > 0 || placements.length > 0)) setModal({ kind: "newGame" });
        else setModal({ kind: "level" });
    }

    const isCellFree = (row: number, column: number) =>
        !!game && !game.board[row][column] && !placedByCell.has(cellKey(row, column));

    // Put a rack tile (or move a tile placed this turn) onto an empty square.
    function placeTile(tileId: number, row: number, column: number) {
        if (!yourTurn || !isCellFree(row, column)) return;
        if (placedById.get(tileId)) {
            setPlacements((list) => list.map((p) => (p.tileId === tileId ? { ...p, row, column } : p)));
            return;
        }
        const tile = rack.find((candidate) => candidate.id === tileId);
        if (!tile) return;
        if (tile.letter === null) {
            setModal({ kind: "blank", tileId, row, column });
            return;
        }
        setPlacements((list) => [...list, { tileId, row, column, letter: tile.letter!, blank: false }]);
    }

    function returnTile(tileId: number) {
        setPlacements((list) => list.filter((p) => p.tileId !== tileId));
    }

    function handleCellClick(row: number, column: number) {
        if (!yourTurn) return;
        const placed = placedByCell.get(cellKey(row, column));
        if (placed) {
            returnTile(placed.tileId);
            return;
        }
        if (selectedTileId !== null && isCellFree(row, column)) {
            placeTile(selectedTileId, row, column);
            setSelectedTileId(null);
        }
    }

    // Your move is done: the board changes hands.
    function endYourTurn(next: LiterkiGameState) {
        setGame(next);
        setPlacements([]);
        setSelectedTileId(null);
    }

    function handlePlay() {
        if (current?.state === "error") {
            setAttempt((n) => n + 1);
            return;
        }
        if (!canPlay || !game) return;
        endYourTurn(playMove(game, placements));
    }

    function handleShuffle() {
        if (!game) return;
        setGame({ ...game, racks: { ...game.racks, you: shuffleDeck(game.racks.you) } });
        setSelectedTileId(null);
    }

    if (!game) {
        return (
            <main className="literki">
                <header className="literki__header">
                    <button className="literki__back-button" onClick={() => navigate("/")}>
                        {t.utils.backToMenu}
                    </button>
                    <h2>{t.games.literki}</h2>
                    <span className="literki__header-spacer" />
                </header>
                <LevelPickerModal onSelect={startNewGame} />
            </main>
        );
    }

    const bonusLabel = (bonus: Bonus | null) =>
        bonus && bonus !== "start" ? t.literki.bonus[bonus] : "";
    const playerName = (player: "you" | "ai") => (player === "you" ? t.literki.you : t.literki.computer);

    // Text under the board: whose turn it is, what your move would score, or the last move.
    let status: ReactNode;
    if (aiThinking) {
        status = aiFailed ? (
            <span className="literki__status--problem">
                {t.literki.aiError}{" "}
                <button
                    type="button"
                    className="literki__inline-button"
                    onClick={() => { setAiFailed(false); setAiAttempt((n) => n + 1); }}
                >
                    {t.literki.retry}
                </button>
            </span>
        ) : (
            <span className="literki__thinking">{t.literki.thinking}</span>
        );
    } else if (placements.length === 0 || !check) {
        const last = game.lastMove;
        const lastText = !last ? null : last.kind === "play" ? (
            <>{playerName(last.by)}: <strong>{last.words.join(", ")}</strong> +{last.points}. </>
        ) : (
            <>{playerName(last.by)} {last.kind === "pass" ? t.literki.passed : t.literki.exchangedTiles}. </>
        );
        status = (
            <span>
                {lastText}
                {!finished && (last ? t.literki.yourTurn : `${t.literki.hint} ${t.literki.problems.mustCoverStart}`)}
            </span>
        );
    } else if (!check.ok) {
        status = <span className="literki__status--problem">{t.literki.problems[check.problem]}</span>;
    } else if (!current) {
        status = <span>{t.literki.checking}</span>;
    } else if (current.state === "error") {
        status = <span className="literki__status--problem">{t.literki.dictionaryError}</span>;
    } else {
        status = (
            <span className="literki__words">
                {check.words.map((word, index) => {
                    const ok = current.valid.get(word.text);
                    return (
                        <span key={index} className={`literki__word ${ok ? "literki__word--ok" : "literki__word--bad"}`}>
                            {word.text} {ok ? `${word.points}` : `– ${t.literki.notAWord}`}
                        </span>
                    );
                })}
                {check.allTilesBonus && (
                    <span className="literki__word literki__word--ok">{t.literki.allTiles} +{ALL_TILES_BONUS}</span>
                )}
                {allWordsValid && <strong className="literki__move-total">= {check.points}</strong>}
            </span>
        );
    }

    const draggedTile = activeDragId === null ? null : (() => {
        const placed = placedById.get(activeDragId);
        if (placed) return { letter: placed.letter, blank: placed.blank };
        const tile = rack.find((candidate) => candidate.id === activeDragId);
        return tile ? { letter: tile.letter, blank: tile.letter === null } : null;
    })();

    const cells: ReactNode[] = [];
    for (let row = 0; row < BOARD_SIZE; row++) {
        for (let column = 0; column < BOARD_SIZE; column++) {
            const key = cellKey(row, column);
            const fixed = game.board[row][column];
            const placed = placedByCell.get(key);
            const bonus = bonusAt(row, column);
            let content: ReactNode = undefined;
            if (fixed) {
                content = (
                    <span className="literki__tile literki__tile--fixed">
                        <TileFace letter={fixed.letter} blank={fixed.blank} />
                    </span>
                );
            } else if (placed) {
                content = (
                    <DraggableTile
                        tileId={placed.tileId}
                        letter={placed.letter}
                        blank={placed.blank}
                        className={`literki__tile--pending ${
                            check?.ok && current?.state === "done"
                                ? (allWordsValid ? "literki__tile--pending-ok" : "literki__tile--pending-bad")
                                : ""
                        }`}
                        label={placed.letter}
                        onClick={() => returnTile(placed.tileId)}
                    />
                );
            }
            cells.push(
                <BoardCell
                    key={key}
                    row={row}
                    column={column}
                    bonus={row === CENTER && column === CENTER ? "start" : bonus}
                    bonusLabel={bonusLabel(bonus)}
                    highlighted={lastCells.has(key) && game.lastMove ? game.lastMove.by : null}
                    onClick={() => handleCellClick(row, column)}
                >
                    {content}
                </BoardCell>,
            );
        }
    }

    return (
        <main className="literki">
            <header className="literki__header">
                <button className="literki__back-button" onClick={() => navigate("/")}>
                    {t.utils.backToMenu}
                </button>
                <h2>{t.games.literki}</h2>
                <button className="literki__new-game-button" onClick={requestNewGame}>
                    {t.utils.newGame}
                </button>
            </header>

            <div className="literki__stats">
                <span className={`literki__player ${yourTurn ? "literki__player--active" : ""}`}>
                    {t.literki.you}: <strong>{game.scores.you}</strong>
                </span>
                <span className={`literki__player ${aiThinking ? "literki__player--active" : ""}`}>
                    {t.literki.computer} ({t.literki.levels[game.level]}): <strong>{game.scores.ai}</strong>
                </span>
                <span>{t.literki.bag}: <strong>{game.bag.length}</strong></span>
            </div>

            <DragDropProvider
                sensors={cardDragSensors}
                onDragStart={(event) => {
                    const id = event.operation.source?.id;
                    if (id === undefined) return;
                    setActiveDragId(Number(String(id).replace("tile-", "")));
                    setSelectedTileId(null);
                }}
                onDragEnd={(event) => {
                    setActiveDragId(null);
                    const source = event.operation.source;
                    const target = event.operation.target;
                    if (!source || !target || event.canceled) return;
                    const tileId = Number(String(source.id).replace("tile-", ""));
                    const targetId = String(target.id);
                    if (targetId === "rack") {
                        returnTile(tileId);
                        return;
                    }
                    if (targetId.startsWith("cell-")) {
                        const [row, column] = targetId.slice(5).split("-").map(Number);
                        placeTile(tileId, row, column);
                    }
                }}
            >
                <div className="literki__area" ref={areaRef}>
                    {cellSize > 0 && (
                        <div
                            key={gameId}
                            className={`literki__board ${finished ? "literki__board--finished" : ""}`}
                            style={{ "--cell": `${cellSize}px`, "--size": BOARD_SIZE } as CSSProperties}
                        >
                            {cells}
                        </div>
                    )}
                </div>

                <p className="literki__status" aria-live="polite">{status}</p>

                <div
                    className={`literki__rack-row ${yourTurn ? "" : "literki__rack-row--waiting"}`}
                    style={{ "--rack-tile": `${rackTileSize}px` } as CSSProperties}
                >
                    <RackArea>
                        {rackTiles.map((tile) => (
                            <DraggableTile
                                key={tile.id}
                                tileId={tile.id}
                                letter={tile.letter}
                                blank={tile.letter === null}
                                className="literki__tile--rack"
                                selected={selectedTileId === tile.id}
                                disabled={!yourTurn}
                                label={tile.letter ?? "?"}
                                onClick={() => yourTurn && setSelectedTileId((id) => (id === tile.id ? null : tile.id))}
                            />
                        ))}
                        {Array.from({ length: Math.max(0, 7 - rackTiles.length) }, (_, index) => (
                            <span key={`slot-${index}`} className="literki__rack-slot" />
                        ))}
                    </RackArea>
                </div>

                <DragOverlay dropAnimation={null}>
                    {() => draggedTile && (
                        <div className="literki__drag-tile" style={{ width: rackTileSize, height: rackTileSize }}>
                            <TileFace letter={draggedTile.letter} blank={draggedTile.blank} />
                        </div>
                    )}
                </DragOverlay>
            </DragDropProvider>

            <div className="literki__controls">
                <button type="button" onClick={() => setPlacements([])} disabled={placements.length === 0}>
                    {t.literki.recall}
                </button>
                <button type="button" onClick={handleShuffle} disabled={finished || rackTiles.length < 2}>
                    {t.literki.shuffle}
                </button>
                <button
                    type="button"
                    onClick={() => { setPlacements([]); setModal({ kind: "exchange" }); }}
                    disabled={!yourTurn || game.bag.length === 0}
                >
                    {t.literki.exchange}
                </button>
                <button type="button" onClick={() => setModal({ kind: "pass" })} disabled={!yourTurn}>
                    {t.literki.pass}
                </button>
                <button type="button" onClick={() => setModal({ kind: "finish" })} disabled={finished}>
                    {t.literki.finish}
                </button>
                <button
                    type="button"
                    className="literki__play-button"
                    onClick={handlePlay}
                    disabled={!canPlay && !(yourTurn && current?.state === "error")}
                >
                    {t.literki.play}{canPlay && check?.ok ? ` +${check.points}` : ""}
                </button>
            </div>

            <p className="literki__credit">{t.literki.credit}</p>

            {modal?.kind === "blank" && (
                <BlankPickerModal
                    onCancel={() => setModal(null)}
                    onPick={(letter) => {
                        const { tileId, row, column } = modal;
                        if (isCellFree(row, column)) {
                            setPlacements((list) => [...list, { tileId, row, column, letter, blank: true }]);
                        }
                        setModal(null);
                    }}
                />
            )}
            {modal?.kind === "exchange" && (
                <ExchangeModal
                    rack={game.racks.you}
                    maxTiles={Math.min(7, game.bag.length)}
                    onCancel={() => setModal(null)}
                    onExchange={(tileIds) => {
                        endYourTurn(exchangeTiles(game, tileIds));
                        setModal(null);
                    }}
                />
            )}
            {modal?.kind === "pass" && (
                <ConfirmModal
                    title={t.literki.passTitle}
                    text={t.literki.passText}
                    confirmLabel={t.literki.pass}
                    onCancel={() => setModal(null)}
                    onConfirm={() => {
                        endYourTurn(passTurn(game));
                        setModal(null);
                    }}
                />
            )}
            {modal?.kind === "finish" && (
                <ConfirmModal
                    title={t.literki.finishTitle}
                    text={t.literki.finishText}
                    confirmLabel={t.literki.finish}
                    onCancel={() => setModal(null)}
                    onConfirm={() => {
                        endYourTurn(finishGame(game));
                        setModal(null);
                    }}
                />
            )}
            {modal?.kind === "newGame" && (
                <ConfirmModal
                    title={t.literki.newGameTitle}
                    text={t.literki.newGameText}
                    confirmLabel={t.utils.newGame}
                    onCancel={() => setModal(null)}
                    onConfirm={() => setModal({ kind: "level" })}
                />
            )}
            {modal?.kind === "level" && (
                <LevelPickerModal onSelect={startNewGame} onCancel={() => setModal(null)} />
            )}
            {finished && !modal && (
                <ResultModal
                    state={game}
                    bestScore={isNewRecord ? game.scores.you : previousBest}
                    isNewRecord={isNewRecord}
                    onNewGame={() => setModal({ kind: "level" })}
                />
            )}
        </main>
    );
}

export default Literki;
