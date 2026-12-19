import { useState, useEffect, useRef} from 'react'
import { LanguageProvider, useLanguage } from '@/LanguageContext'
import { useNavigate } from "react-router-dom";
import { dealSeededSpiderGame, pickWinnableSpiderSeed } from '@/games/spider/deals';
import { autoMoveSequence, dealFromStock, moveSequenceToTableau, canPlaceSequenceOnTableau, canMoveFromTableau } from '@/games/spider/game';
import SpiderTableau from '@/games/spider/components/SpiderTableau';
import useSpiderLayout from '@/games/spider/hooks/useSpiderLayout';
import type { SpiderDifficulty, SpiderGameState } from '@/games/spider/types';
import SpiderTopRow from '@/games/spider/components/SpiderTopRow';
import "@/games/spider/spider.css"
import { DragDropProvider, DragOverlay } from '@dnd-kit/react';
import { cardDragSensors } from "@/games/common/dndSensors";
import { columnCardSpacing } from "@/games/common/layoutUtils";
import DifficultyModal from '@/games/spider/components/SpiderDifficultyModal';
import SpiderVictoryModal from '@/games/spider/components/SpiderVictoryModal'
import useWinStats from '@/games/common/hooks/useWinStats'
import { captureDragOverlayPositions, resetCardPositions } from '@/games/common/cardMotion';
import { getDealDuration } from '@/games/common/hooks/useCardDealAnimation';

function Spider() {
    const navigate = useNavigate();
    const {t} = useLanguage()

    const [gameState, setGameState] = useState<SpiderGameState | null>(null)
    const [isDealing, setIsDealing] = useState(false);
    const [dealId, setDealId] = useState(0);

    const stockRef = useRef<HTMLDivElement | null>(null);
    const lastSeedRef = useRef<number | undefined>(undefined);
    const [activeDragId, setActiveDragId] = useState<string | null>(null);

    const [invalidCardIds, setInvalidCardIds] = useState<string[]>([])

    const [showDifficultyModal, setShowDifficultyModal] = useState(true)
    const getWinStats = useWinStats(gameState, isDealing, dealId)

    const {
        boardRef,
        topRowRef,
        cardWidth,
        cardHeight,
        tableauGap,
        topRowGap,
        boardGap,
        tableauHeight
    } = useSpiderLayout(gameState)

    useEffect(() => {
        if (!isDealing) {
            return;
        }

        // Every new deal puts 54 cards on the tableau.
        const timeout = setTimeout(() => {
            setIsDealing(false);
        }, getDealDuration(54) + 100);

        return () => {
            clearTimeout(timeout);
        };
    }, [isDealing, dealId]);

    function showDifficultySetting(){
        setShowDifficultyModal(true)
    }    

    function startNewGame(
        selectedDifficulty: SpiderDifficulty
    ) {
        // Every deal comes from a list of deals the solver has proven winnable.
        const seed = pickWinnableSpiderSeed(selectedDifficulty, lastSeedRef.current);
        lastSeedRef.current = seed;

        const newGame = dealSeededSpiderGame(seed, selectedDifficulty);

        resetCardPositions();

        setGameState(newGame);
        setDealId((id) => id + 1);
        setIsDealing(true);
        setShowDifficultyModal(false);
    }

    // Tap-to-move: the run starting at the tapped card goes to the best column for it.
    // A run with nowhere to go shakes.
    function handleCardClick(columnIndex: number, cardIndex: number) {
        if (!gameState) {
            return
        }

        const result = autoMoveSequence(
            gameState.tableau,
            gameState.completedSequences,
            columnIndex,
            cardIndex
        )

        if (!result) {
            setInvalidCardIds(
                gameState.tableau[columnIndex].slice(cardIndex).map((card) => card.id)
            )
            setTimeout(() => {
                setInvalidCardIds([])
            }, 350)
            return
        }

        setGameState({
            ...gameState,
            tableau: result.tableau,
            completedSequences: result.completedSequences,
        })
    }

    function handleStockClick() {
        if(!gameState){
            return
        }

        setGameState(
            dealFromStock(gameState)
        )
    }

    function SpiderDragOverlay({
        gameState,
        cardWidth,
        cardHeight,
        sourceId,
    }: {
        gameState: SpiderGameState;
        cardWidth: number;
        cardHeight: number;
        sourceId: string;
    }) {
        const cardId = sourceId.replace("card-", "")

        const columnIndex = gameState.tableau.findIndex(
            (column) => column.some((card) => card.id === cardId)
        )

        if(columnIndex === -1){
            return null
        }

        const column = gameState.tableau[columnIndex]

        const cardIndex = column.findIndex(
            (card) => card.id === cardId
        )

        if(cardIndex === -1){
            return null
        }

        const cardsToMove = column.slice(cardIndex)

        // Same spacing as the column it came from, so the carried stack looks unchanged.
        const spacing = columnCardSpacing(column.length, tableauHeight, cardHeight)

        return (
            <div
                className='spider__drag-overlay-stack'
                style={{
                    width: `${cardWidth}px`,
                    height: `${cardHeight
                        + Math.max(0, cardsToMove.length -1) * spacing
                    }px`
                }}
            >
                {cardsToMove.map((card, index) => (
                    <img
                        key={card.id}
                        className='spider__drag-overlay-card'
                        data-overlay-card-id={card.id}
                        src={card.image}
                        alt={`${card.value} ${card.suit}`}
                        draggable={false}
                        style={{
                            top: `${index * spacing}px`,
                        }}
                    />
                ))}
            </div>
        )
    }

    function isGameWon(gameState: SpiderGameState): boolean {
        return gameState.completedSequences.length >= 8
    }

    return (
        <main className="spider">
            <header className="spider__header">
                <button
                    className="spider__back-button"
                    onClick={() => navigate("/")}
                >
                    {t.utils.backToMenu}
                </button>

                <h2>{t.games.spider}</h2>

                <button
                    className="spider__new-game-button"
                    onClick={() => setShowDifficultyModal(true)}
                >
                    {t.utils.newGame}
                </button>
            </header>

            {gameState && (
                <div
                    className="spider__board"
                    ref={boardRef}
                    style={
                        {
                            "--card-width": `${cardWidth}px`,
                            "--card-height": `${cardHeight}px`,
                            "--tableau-gap": `${tableauGap}px`,
                            "--top-row-gap": `${topRowGap}px`,
                            "--board-gap": `${boardGap}px`,
                        } as React.CSSProperties
                    }
                >
                    <DragDropProvider
                      sensors={cardDragSensors}
                        onDragStart={(event) => {
                            const source = event.operation.source;

                            if (!source) {
                                return;
                            }

                            setActiveDragId(String(source.id));
                        }}

                        onDragEnd={(event) => {
                            // The dropped cards glide from where they were released (see cardMotion.ts).
                            captureDragOverlayPositions();
                            setActiveDragId(null);

                            const source = event.operation.source;
                            const target = event.operation.target;

                            if (!source || !target || !gameState) {
                                return;
                            }

                            const sourceId = String(source.id);
                            const targetId = String(target.id);

                            const cardId = sourceId.replace("card-", "");

                            if (!targetId.startsWith("tableau-")) {
                                return;
                            }

                            const targetColumnIndex = Number(
                                targetId.replace("tableau-", "")
                            );

                            if (
                                !Number.isInteger(targetColumnIndex)
                            ) {
                                return;
                            }

                            const sourceColumnIndex =
                                gameState.tableau.findIndex(
                                    (column) =>
                                        column.some(
                                            (card) => card.id === cardId
                                        )
                                );

                            if (sourceColumnIndex === -1) {
                                return;
                            }

                            const cardIndex =
                                gameState.tableau[sourceColumnIndex].findIndex(
                                    (card) => card.id === cardId
                                );

                            if (cardIndex === -1) {
                                return;
                            }

                            const cardsToMove =
                                gameState.tableau[sourceColumnIndex].slice(cardIndex);

                            const canMove =
                                canMoveFromTableau(
                                    gameState.tableau,
                                    sourceColumnIndex,
                                    cardIndex
                                ) &&
                                canPlaceSequenceOnTableau(
                                    gameState.tableau,
                                    targetColumnIndex,
                                    cardsToMove
                                );

                            if (!canMove) {
                                setInvalidCardIds(
                                    cardsToMove.map((card) => card.id)
                                );

                                setTimeout(() => {
                                    setInvalidCardIds([]);
                                }, 350);

                                return;
                            }                            

                            const result = moveSequenceToTableau(
                                gameState.tableau,
                                gameState.completedSequences,
                                sourceColumnIndex,
                                cardIndex,
                                targetColumnIndex
                            );

                            setGameState({
                                ...gameState,
                                tableau: result.tableau,
                                completedSequences:
                                    result.completedSequences,
                            });
                        }}
                    >
                        <SpiderTopRow
                            stock={gameState.stock}
                            completedSequences={gameState.completedSequences}
                            topRowRef={topRowRef}
                            onStockClick={handleStockClick}
                            stockRef={stockRef}
                        />

                        <SpiderTableau
                            key={dealId}
                            tableau={gameState.tableau}
                            cardWidth={cardWidth}
                            cardHeight={cardHeight}
                            tableauHeight={tableauHeight}
                            tableauGap={tableauGap}
                            activeDragId={activeDragId}
                            invalidCardIds={invalidCardIds}
                            onCardClick={handleCardClick}
                            isDealing={isDealing}
                            stockRef={stockRef}
                            dealId={dealId}
                        />

                        <DragOverlay dropAnimation={null}>
                            {(source) => {
                                // Only while a drag is active: the overlay must be empty the moment the card is dropped.
                                if(!gameState || !activeDragId){
                                    return null
                                }

                                return (
                                    <SpiderDragOverlay
                                        gameState={gameState}
                                        cardWidth={cardWidth}
                                        cardHeight={cardHeight}
                                        sourceId={String(source.id)}
                                    />
                                )
                            }}
                        </DragOverlay>
                    </DragDropProvider>

                {isGameWon(gameState) && (
                    <SpiderVictoryModal
                        onNewGame={showDifficultySetting}
                        difficulty={gameState.difficulty}
                        getStats={getWinStats}
                    />
                )}                    
                </div>
            )}

            {showDifficultyModal && (
                <DifficultyModal
                    onSelect={startNewGame}
                />
            )}
        </main>
    )
}

export default Spider