import { useNavigate } from "react-router-dom";
import { useState, useEffect, useRef } from "react"
import type {GameState, Difficulty, CardSource} from "../games/solitaire/types"
import type {Card as CardType} from "../games/common/typesUtils"
import { dealSeededGame, pickWinnableSeed } from "../games/solitaire/deals"
import { autoMoveCard, drawFromStock, recycleWaste, moveCardToFoundation, moveCardToTableau } from "../games/solitaire/game"
import Tableau from "../games/solitaire/components/Tableau"
import "../games/solitaire/solitaire.css"
import useSolitaireLayout from "../games/solitaire/hooks/useSolitaireLayout"
import TopRow from "../games/solitaire/components/TopRow";
import { DragDropProvider, DragOverlay } from "@dnd-kit/react";
import { cardDragSensors } from "@/games/common/dndSensors";
import { columnCardSpacing } from "@/games/common/layoutUtils";
import VictoryModal from "../games/solitaire/components/VictoryModal";
import useWinStats from "@/games/common/hooks/useWinStats";
import { LanguageProvider, useLanguage } from "@/LanguageContext";
import DifficultyModal from "@/games/solitaire/components/DifficultyModal";
import { captureDragOverlayPositions, forgetCardPositions, resetCardPositions } from "@/games/common/cardMotion";
import { getDealDuration } from "@/games/common/hooks/useCardDealAnimation";

function Solitaire() {
  const navigate = useNavigate();

  const {t} = useLanguage()

  const [gameState, setGameState] = useState<GameState | null>(null)
  const [isDealing, setIsDealing] = useState(false);
  const [dealId, setDealId] = useState(0);
  const stockRef = useRef<HTMLDivElement | null>(null);
  const lastSeedRef = useRef<number | undefined>(undefined);
  const [showDifficultyModal, setShowDifficultyModal] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [invalidCardId, setInvalidCardId] = useState<string | null>(null)
  const getWinStats = useWinStats(gameState, isDealing, dealId)

  useEffect(() => {
    setShowDifficultyModal(true)
  }, [])

  useEffect(() => {
      if (!isDealing) {
          return;
      }

      // Every new deal puts 28 cards on the tableau.
      const timeout = setTimeout(() => {
          setIsDealing(false);
      }, getDealDuration(28) + 100);

      return () => {
          clearTimeout(timeout);
      };
  }, [isDealing, dealId]);  

  const {
    boardRef,
    topRowRef,
    cardWidth,
    cardHeight,
    tableauGap,
    topRowGap,
    boardGap,
    tableauHeight,
  } = useSolitaireLayout(gameState);

  /* start new game */
  function showDifficultySetting(){
    setShowDifficultyModal(true)
  }

  function startNewGame(difficulty: Difficulty) {
    // Every deal comes from a list of deals the solver has proven winnable.
    const seed = pickWinnableSeed(difficulty, lastSeedRef.current)
    lastSeedRef.current = seed

    const newGame = dealSeededGame(seed, difficulty)

    resetCardPositions()

    setGameState(newGame)
    setDealId((id) => id + 1);
    setIsDealing(true)
    setShowDifficultyModal(false)
  }

  function handleStockClick() {
    if(!gameState){
      return
    }

    if(gameState.stock.length > 0) {
      setGameState(drawFromStock(gameState))
      return
    }

    // Recycled cards go back into the stock and fly out of it again when drawn.
    forgetCardPositions(gameState.waste.map((card) => card.id))
    setGameState(recycleWaste(gameState))
  }

  function flagInvalid(cardId: string) {
    setInvalidCardId(cardId)
    setTimeout(() => {
      setInvalidCardId(null)
    }, 350)
  }

  // Tap-to-move: a tapped card goes to its foundation if it can, otherwise to the first
  // column that takes it. A card with nowhere to go shakes.
  function playTap(card: CardType, source: CardSource) {
    if (!gameState) {
      return
    }

    const next = autoMoveCard(gameState, card, source)

    if (next === gameState) {
      flagInvalid(card.id)
      return
    }

    setGameState(next)
  }

  function handleWasteClick() {
    const card = gameState?.waste.at(-1)

    if (card) {
      playTap(card, { type: "waste" })
    }
  }

  function handleTableauCardClick(
    card: CardType,
    columnIndex: number
  ) {
    playTap(card, { type: "tableau", columnIndex })
  }

  function SolitaireDragOverlay({
    gameState,
    cardWidth,
    cardHeight,
    sourceId,
  }: {
    gameState: GameState;
    cardWidth: number;
    cardHeight: number;
    sourceId: string;
  }) {
    const cardId = sourceId.replace("card-", "")

    //waste
    const wasteCard = gameState.waste.find(
      (card) => card.id === cardId
    )

    if(wasteCard){
      return (
        <img
          className="solitaire__drag-overlay-card"
          data-overlay-card-id={wasteCard.id}
          src={wasteCard.image}
          alt={`${wasteCard.value} ${wasteCard.suit}`}
          draggable={false}
        />
      )
    }

    //foundation
    const foundationIndex = gameState.foundations.findIndex(
      (foundation) =>
        foundation.some((card) => card.id === cardId)
    );

    if (foundationIndex !== -1) {
      const foundationCard =
        gameState.foundations[foundationIndex].at(-1);

      if (!foundationCard || foundationCard.id !== cardId) {
        return null;
      }

      return (
        <img
          className="solitaire__drag-overlay-card"
          data-overlay-card-id={foundationCard.id}
          src={foundationCard.image}
          alt={`${foundationCard.value} ${foundationCard.suit}`}
          draggable={false}
        />
      );
    }    

    //tableau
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

    //take all cards from dragged card to end of column
    const cardsToMove = column.slice(cardIndex)

    // Same spacing as the column it came from, so the carried stack looks unchanged.
    const spacing = columnCardSpacing(column.length, tableauHeight, cardHeight)

    return (
      <div
        className="solitaire__drag-overlay-stack"
        style={{
          width: `${cardWidth}px`,
          height: `${
            cardHeight +
            Math.max(0, cardsToMove.length - 1) * spacing
          }px`,
        }}
      >
        {cardsToMove.map((card, index) => (
          <img
            key={card.id}
            className="solitaire__drag-overlay-card"
            data-overlay-card-id={card.id}
            src={card.image}
            alt={`${card.value} ${card.suit}`}
            draggable={false}
            style={{
              top: `${index * spacing}px`
            }}
          />
        ))}
      </div>
    )
  }

  function isGameWon(gameState: GameState): boolean {
    return gameState.foundations.every(
      (foundation) => foundation.length === 13
    )
  }

  return (
    <main className="solitaire">
      <header className="solitaire__header">
        <button className="solitaire__back-button" onClick={() => navigate("/")}>
          {t.utils.backToMenu}
        </button>

        <h2>{t.games.solitaire}</h2>

        <button className="solitaire__new-game-button" onClick={showDifficultySetting}>
          {t.utils.newGame}
        </button>
      </header>

      {gameState && (
        <div 
          className="solitaire__board" 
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
              if(!source)
                return

              setActiveDragId(String(source.id))
            }}
            onDragEnd={(event) => {
              // The dropped cards glide from where they were released (see cardMotion.ts).
              captureDragOverlayPositions()
              setActiveDragId(null)
              const source = event.operation.source;
              const target = event.operation.target;

              if(!source || !target || !gameState) {
                return;
              }

              const sourceId = String(source.id)
              const targetId = String(target.id)              

              const cardId = String(source.id).replace("card-", "")


              const card = 
                gameState?.waste.find((card) => card.id === cardId) ??
                gameState?.tableau
                  .flat()
                  .find((card) => card.id === cardId) ??
                gameState.foundations
                  .flat()
                  .find((card) => card.id === cardId)

              if(!card){
                return
              }

              const sourceType =
                gameState.waste.some((card) => card.id === cardId)
                  ? { type: "waste" as const }
                  : (() => {
                      const columnIndex = gameState.tableau.findIndex(
                        (column) =>
                          column.some((card) => card.id === cardId)
                      );

                      if (columnIndex !== -1) {
                        return {
                          type: "tableau" as const,
                          columnIndex,
                        };
                      }

                      const foundationIndex =
                        gameState.foundations.findIndex(
                          (foundation) =>
                            foundation.some((card) => card.id === cardId)
                        );

                      return {
                        type: "foundation" as const,
                        foundationIndex,
                      };
                    })();

              //Drop on foundation
              if (targetId.startsWith("foundation-")) {
                const foundationIndex = Number(
                  String(target.id).replace("foundation-", "")
                )
              
                setGameState(
                  moveCardToFoundation(
                    gameState,
                    card,
                    sourceType,
                    foundationIndex
                  )
                )
                
                return
              }

              //Drop on tableau
              if(targetId.startsWith("tableau-")) {

                const targetColumnIndex = Number(
                  targetId.replace("tableau-", "")
                )

                setGameState(
                  moveCardToTableau(
                    gameState,
                    card,
                    sourceType,
                    targetColumnIndex
                  )
                )

                return
              }
            }}
          >
            {/* Top row: stock, waste and foundations */}
            <TopRow
              stock={gameState.stock}
              waste={gameState.waste}
              foundations={gameState.foundations}
              topRowRef={topRowRef}
              stockRef={stockRef}
              onStockClick={handleStockClick}
              onWasteClick={handleWasteClick}
              activeDragId={activeDragId}
              invalidCardId={invalidCardId}
            />

            {/* Tableau */}
            <Tableau
              key={dealId}
              tableau={gameState.tableau}
              cardHeight={cardHeight}
              availableHeight={tableauHeight}
              onCardClick={handleTableauCardClick}
              activeDragId={activeDragId}
              invalidCardId={invalidCardId}
              isDealing={isDealing}
              stockRef={stockRef}
              dealId={dealId}
            />

            <DragOverlay dropAnimation={null}>
              {(source) => {
                // Only while a drag is active: the overlay must be empty the moment the card is dropped.
                if(!gameState || !activeDragId) {
                  return null
                }

                return (
                  <SolitaireDragOverlay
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
            <VictoryModal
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
  );
}

export default Solitaire;