import type { Card } from "@/games/common/typesUtils"
import type { SpiderDifficulty, SpiderGameState, SpiderCardSource } from "./types"

const TABLEAU_COLUMN_COUNT = 10

export function dealSpiderGame(
    deck: Card[],
    difficulty: SpiderDifficulty
): SpiderGameState {
    const tableau: Card[][] = Array.from(
        {length: TABLEAU_COLUMN_COUNT},
        () => []
    )

    let currenCardIndex = 0

    //first 4 columns = 6 cards / last 6 columns = 5 cards

    for(let column = 0; column < TABLEAU_COLUMN_COUNT; column++){
        const cardsInColumn = column < 4 ? 6 : 5

        for(let row = 0; row < cardsInColumn; row++){
            const card = deck[currenCardIndex]

            if(!card){
                break
            }

            tableau[column].push({
                ...card,
                faceUp: row === cardsInColumn - 1,
            })

            currenCardIndex++;
        }
    }

    const stock = deck
        .slice(currenCardIndex)
        .map((card) => ({
            ...card,
            faceUp: false,
        }))

    return {
        stock,
        tableau,
        completedSequences: [],
        difficulty,
    }
}
    
export function dealFromStock(
    gameState: SpiderGameState
): SpiderGameState {
    if(gameState.stock.length < TABLEAU_COLUMN_COUNT){
        return gameState
    }

    if(gameState.tableau.some((column) => column.length === 0)){
        return gameState
    }

    const stock = [...gameState.stock]
    const tableau = gameState.tableau.map(
        (column) => [...column]
    )

    for(let columnIndex = 0; columnIndex < TABLEAU_COLUMN_COUNT; columnIndex++){
        const card = stock.pop();

        if(!card){
            break
        }

        tableau[columnIndex].push({
            ...card,
            faceUp: true,
        })
    }

    const result = removeCompletedSequences(
        tableau,
        gameState.completedSequences
    )

    return{
        ...gameState,
        stock,
        tableau: result.tableau,
        completedSequences: result.completedSequences,
    }
}

export function revealTopCard(
    column: Card[]
): Card[] {
    if(column.length === 0){
        return column;
    }

    const topCard = column.at(-1)

    if(!topCard || topCard.faceUp) {
        return column
    }

    return [
        ...column.slice(0, -1),
        {
            ...topCard,
            faceUp: true,
        },
    ]
}

export function isValidSpiderSequence(
    cards: Card[]
): boolean {
    if(cards.length === 0){
        return false
    }

    if(cards.some((card) => !card.faceUp)){
        return false
    }

    for(let i = 0; i < cards.length - 1; i++) {
        const current = cards[i]
        const next = cards[i + 1]

        if(current.rank !== next.rank + 1){
            return false
        }

        if(current.suit !== next.suit){
            return false
        }
    }

    return true
}

export function canMoveFromTableau(
    tableau: Card[][],
    columnIndex: number,
    cardIndex: number,
): boolean {
    const column = tableau[columnIndex]

    if(!column){
        return false
    }

    const cardsToMove = column.slice(cardIndex)

    return isValidSpiderSequence(cardsToMove)
}

export function canPlaceSequenceOnTableau(
    tableau: Card[][],
    targetColumnIndex: number,
    cardsToMove: Card[],
): boolean {
    if(cardsToMove.length === 0){
        return false
    }

    const targetColumn = tableau[targetColumnIndex]

    if(!targetColumn){
        return false
    }

    if(targetColumn.length === 0){
        return true
    }

    const targetCard = targetColumn.at(-1)

    if(!targetCard){
        return false
    }

    return cardsToMove[0].rank === targetCard.rank - 1
}

export function moveSequenceToTableau(
    tableau: Card[][],
    completedSequences: Card[][],
    sourceColumnIndex: number,
    cardIndex: number,
    targetColumnIndex: number
): {
    tableau: Card[][];
    completedSequences: Card[][];
} {
    if (sourceColumnIndex === targetColumnIndex) {
        return {
            tableau,
            completedSequences,
        };
    }

    const sourceColumn = tableau[sourceColumnIndex];
    const targetColumn = tableau[targetColumnIndex];

    const cardsToMove = sourceColumn.slice(cardIndex);

    if (!canMoveFromTableau(
        tableau,
        sourceColumnIndex,
        cardIndex
    )) {
        return {
            tableau,
            completedSequences,
        };
    }

    if (!canPlaceSequenceOnTableau(
        tableau,
        targetColumnIndex,
        cardsToMove
    )) {
        return {
            tableau,
            completedSequences,
        };
    }

    const newTableau = tableau.map((column) => [...column]);

    newTableau[sourceColumnIndex] =
        newTableau[sourceColumnIndex].slice(0, cardIndex);

    newTableau[targetColumnIndex] = [
        ...newTableau[targetColumnIndex],
        ...cardsToMove,
    ];

    newTableau[sourceColumnIndex] = revealTopCard(newTableau[sourceColumnIndex])

    return removeCompletedSequences(
        newTableau,
        completedSequences
    );
}

function isCompleteSpiderSequence(
    cards: Card[]
): boolean {
    if(cards.length !== 13){
        return false
    }

    if(cards.some((card) => !card.faceUp)){
        return false
    }

    for(let i = 0; i < 13; i++){
        const card = cards[i]

        if(card.rank !== 13 - i){
            return false
        }

        if(i > 0 && card.suit !== cards[0].suit){
            return false
        }
    }

    return true
}

function removeCompletedSequences(
    tableau: Card[][],
    completedSequences: Card[][],
): {
    tableau: Card[][];
    completedSequences: Card[][];
} {
    const newTableau = tableau.map((column) => [...column])
    const newCompletedSequences = [...completedSequences]

    for(let columnIndex = 0; columnIndex < newTableau.length; columnIndex++){
        const column = newTableau[columnIndex]

        if(column.length < 13){
            continue
        }

        const sequence = column.slice(-13)

        if(!isCompleteSpiderSequence(sequence)){
            continue
        }

        newTableau[columnIndex] = column.slice(0, -13)
        newCompletedSequences.push(sequence)

        newTableau[columnIndex] = revealTopCard(newTableau[columnIndex])
    }

    return {
        tableau: newTableau,
        completedSequences: newCompletedSequences,
    }
}
// Tap-to-move (handy on phones): moves the run starting at the tapped card to the best
// column for it: onto the next rank of the same suit, then onto the next rank of any
// suit, then into an empty column. Returns null when it cannot move.
export function autoMoveSequence(
    tableau: Card[][],
    completedSequences: Card[][],
    columnIndex: number,
    cardIndex: number
): { tableau: Card[][]; completedSequences: Card[][] } | null {
    if (!canMoveFromTableau(tableau, columnIndex, cardIndex)) {
        return null
    }

    const card = tableau[columnIndex][cardIndex]
    const rankOf = (target: Card[]) => {
        const top = target.at(-1)
        if (!top) return cardIndex > 0 ? 3 : 99 // empty column: last resort, and pointless for a whole column
        if (top.rank !== card.rank + 1) return 99
        return top.suit === card.suit ? 1 : 2
    }

    const targets = tableau
        .map((target, index) => ({ index, preference: index === columnIndex ? 99 : rankOf(target) }))
        .filter((target) => target.preference < 99)
        .sort((a, b) => a.preference - b.preference)

    for (const target of targets) {
        const result = moveSequenceToTableau(tableau, completedSequences, columnIndex, cardIndex, target.index)
        if (result.tableau !== tableau) {
            return result
        }
    }

    return null
}
