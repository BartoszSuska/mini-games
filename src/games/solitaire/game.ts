import type { GameState, CardSource, Difficulty } from "./types"
import type { Card } from "@/games/common/typesUtils"
import { getCardColor } from "@/games/common/cardUtils"

export function dealGame(deck: Card[], difficulty: Difficulty): GameState {
    const tableau: Card[][] = [
        [],
        [],
        [],
        [],
        [],
        [],
        []
    ]

    let currentCardIndex = 0

    //deal cards to columns on tableau
    for (let column = 0; column < tableau.length; column++) {
        for (let row = 0; row <= column; row++){
            const card = {
                ...deck[currentCardIndex],
                faceUp: row === column //only the last card in each column is face up
            }

            tableau[column].push(card)

            currentCardIndex++
        }
    }

    //remaining cards go to stock
    const stock = deck
        .slice(currentCardIndex)
        .map((card) => ({
            ...card,
            faceUp: false
        }))

    return {
        stock,
        waste: [],
        foundations: [[], [], [], []],
        tableau,
        difficulty,
    }
}

export function drawFromStock(gameState: GameState): GameState {
    if(gameState.stock.length === 0) {
        return gameState
    }

    const stock = [...gameState.stock]
    const waste = [...gameState.waste]

    const cardsToDraw = gameState.difficulty === "easy" ? 1 : 3

    for(let i = 0; i < cardsToDraw; i++){
        const card = stock.pop()

        if(!card){
            break
        }

        waste.push({
            ...card,
            faceUp: true
        })
    }

    return {
        ...gameState,
        stock,
        waste
    }
}

export function recycleWaste(gameState: GameState): GameState {
    if(gameState.stock.length > 0){
        return gameState
    }

    if(gameState.waste.length === 0){
        return gameState
    }

    const stock = [...gameState.waste]
        .reverse()
        .map((card) => ({
            ...card,
            faceUp: false,
        }))
    
    return {
        ...gameState,
        stock,
        waste: []
    }
}

export function getFoundationIndex(
    card: Card,
    foundations: Card[][]
): number {
    return foundations.findIndex((foundation) => {
        if(foundation.length === 0){
            return card.rank === 1;
        }

        const topCard = foundation[foundation.length - 1]

        return (
            topCard.suit === card.suit &&
            card.rank === topCard.rank + 1
        )
    })
}

export function moveCardToFoundation(
    gameState: GameState,
    card: Card,
    source: CardSource,
    foundationIndex: number
): GameState {
    const foundation = gameState.foundations[foundationIndex];

    if (!foundation) {
        return gameState;
    }

    if (foundation.length === 0) {
        if (card.rank !== 1) {
            return gameState;
        }
        } else {
            const topCard = foundation.at(-1);

            if (
                !topCard ||
                topCard.suit !== card.suit ||
                card.rank !== topCard.rank + 1
            ) {
                return gameState;
            }
    }

    return placeCardOnFoundation(gameState, card, source, foundationIndex)
}

export function moveCardToFoundationWithoutGameRules(
  gameState: GameState,
  card: Card,
  source: CardSource,
  foundationIndex: number
): GameState {
    return placeCardOnFoundation(gameState, card, source, foundationIndex)
}

// Moves a single card onto a foundation and removes it from where it came from.
// Only the top card of its pile can go: a card with other cards on top of it,
// or a card that is not where `source` says, leaves the game unchanged.
function placeCardOnFoundation(
    gameState: GameState,
    card: Card,
    source: CardSource,
    foundationIndex: number
): GameState {
    if (!card.faceUp) {
        return gameState
    }

    if (!gameState.foundations[foundationIndex]) {
        return gameState
    }

    let waste = gameState.waste
    let tableau = gameState.tableau
    let foundations = gameState.foundations

    if (source.type === "waste") {
        if (waste.at(-1)?.id !== card.id) {
            return gameState
        }

        waste = waste.slice(0, -1)
    }

    if (source.type === "tableau") {
        const sourceColumn = tableau[source.columnIndex]

        if (!sourceColumn || sourceColumn.at(-1)?.id !== card.id) {
            return gameState
        }

        tableau = tableau.map((column, index) => {
            if (index !== source.columnIndex) {
                return column
            }

            const newColumn = column.slice(0, -1)
            const lastCard = newColumn.at(-1)

            if (lastCard && !lastCard.faceUp) {
                newColumn[newColumn.length - 1] = {
                    ...lastCard,
                    faceUp: true,
                }
            }

            return newColumn
        })
    }

    if (source.type === "foundation") {
        if (source.foundationIndex === foundationIndex) {
            return gameState
        }

        const sourceFoundation = foundations[source.foundationIndex]

        if (!sourceFoundation || sourceFoundation.at(-1)?.id !== card.id) {
            return gameState
        }

        foundations = foundations.map((foundation, index) =>
            index === source.foundationIndex
                ? foundation.slice(0, -1)
                : foundation
        )
    }

    foundations = foundations.map((foundation, index) =>
        index === foundationIndex
            ? [...foundation, card]
            : foundation
    )

    return {
        ...gameState,
        waste,
        tableau,
        foundations
    }
}

function canPlaceOnTableau(
    card: Card,
    targetColumn: Card[]
): boolean {
    const topCard = targetColumn.at(-1)

    if(!topCard){
        return card.rank === 13
    }

    if(card.rank !== topCard.rank -1){
        return false
    }

    if(getCardColor(card.suit) === getCardColor(topCard.suit)){
        return false
    }

    return true
}

export function moveCardToTableau(
    gameState: GameState,
    card: Card,
    source: CardSource,
    targetColumnIndex: number
): GameState {
    if(!card.faceUp){
        return gameState
    }

    if(targetColumnIndex < 0 || targetColumnIndex >= gameState.tableau.length) {
        return gameState
    }

    const targetColumn = gameState.tableau[targetColumnIndex]

    if(!canPlaceOnTableau(card, targetColumn)){
        return gameState
    }

    let cardsToMove: Card[] = []

    if(source.type === "tableau") {
        if(source.columnIndex === targetColumnIndex){
            return gameState
        }

        const sourceColumn = gameState.tableau[source.columnIndex]
        
        const cardIndex = sourceColumn.findIndex(
            (sourceCard) => sourceCard.id === card.id
        )

        if(cardIndex === -1){
            return gameState
        }

        cardsToMove = sourceColumn.slice(cardIndex)
    } else if(source.type === "foundation"){
        if (source.foundationIndex < 0) {
            return gameState;
        }

        const sourceFoundation =
            gameState.foundations[source.foundationIndex];

        if (!sourceFoundation) {
            return gameState;
        }

        const topCard = sourceFoundation.at(-1);

        // Z foundation można zabrać tylko ostatnią kartę
        if (!topCard || topCard.id !== card.id) {
            return gameState;
        }

        cardsToMove = [card];       
    } else{
        cardsToMove = [card]
    }

    let tableau = gameState.tableau.map( 
        (column, index) => { 
            if ( source.type === "tableau" && index === source.columnIndex ) 
            { 
                const cardIndex = column.findIndex( 
                    (sourceCard) => sourceCard.id === card.id ); 
                    
                    if (cardIndex === -1) 
                    { 
                        return column; 
                    } 
                    const newColumn = column.slice(0, cardIndex); 
                    const lastCard = newColumn.at(-1); 
                    
                    if (lastCard && !lastCard.faceUp) 
                    { 
                        newColumn[newColumn.length - 1] = { ...lastCard, faceUp: true, }; 
                    } 
                    return newColumn; 
                } 
                return column; 
            } 
        );    

    tableau = tableau.map(
        (column, index) => {
            if(index === targetColumnIndex){
                return [...column, ...cardsToMove]
            }

            return column
        }
    )

    let waste = gameState.waste

    if(source.type === "waste"){
        waste = gameState.waste.slice(0, -1)
    }

    let foundations = gameState.foundations;

    if (source.type === "foundation") {
        foundations = gameState.foundations.map(
            (foundation, index) => {
                if (index !== source.foundationIndex) {
                    return foundation;
                }

                return foundation.slice(0, -1);
            }
        );
    }    

    return {
        ...gameState,
        waste,
        foundations,
        tableau,
    }
}

// Tap-to-move (handy on phones): sends a tapped card home to its foundation when it is
// the top card of its pile and fits there; otherwise moves it, with the cards on top of
// it, onto the first column that accepts it (columns with cards before empty ones).
// Returns the same state when the card has nowhere to go.
export function autoMoveCard(
    gameState: GameState,
    card: Card,
    source: CardSource
): GameState {
    if (source.type === "foundation" || !card.faceUp) {
        return gameState
    }

    const sourceColumn = source.type === "tableau" ? gameState.tableau[source.columnIndex] : null
    const isTopCard = source.type === "waste"
        ? gameState.waste.at(-1)?.id === card.id
        : sourceColumn?.at(-1)?.id === card.id

    if (isTopCard) {
        const foundationIndex = getFoundationIndex(card, gameState.foundations)
        if (foundationIndex !== -1) {
            const next = moveCardToFoundation(gameState, card, source, foundationIndex)
            if (next !== gameState) {
                return next
            }
        }
    }

    const cardIndex = sourceColumn ? sourceColumn.findIndex((c) => c.id === card.id) : -1
    const targets = gameState.tableau
        .map((column, index) => ({ index, empty: column.length === 0 }))
        .sort((a, b) => Number(a.empty) - Number(b.empty))

    for (const target of targets) {
        if (source.type === "tableau" && target.index === source.columnIndex) {
            continue
        }
        // A king that already heads its own column gains nothing from moving to an empty one.
        if (target.empty && cardIndex === 0) {
            continue
        }
        const next = moveCardToTableau(gameState, card, source, target.index)
        if (next !== gameState) {
            return next
        }
    }

    return gameState
}
