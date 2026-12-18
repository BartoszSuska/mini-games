export function calculateCardWidth(
    availableWidth: number,
    columnCount: number,
    gap: number,
    maxCardWidth: number,
): number {
    const width =
        (availableWidth - gap * (columnCount - 1)) /
        columnCount;

    return Math.min(width, maxCardWidth);
}

export function calculateCardSpacing(
    cardCount: number,
    availableHeight: number,
    cardHeight: number,
    minSpacing: number,
    maxSpacing: number
): number {
    if(cardCount <= 1) {
        return maxSpacing
    }

    if(availableHeight <= 0) {
        return maxSpacing
    }

    const gapCount = cardCount -1

    const availableSpaceForGaps = Math.max(0, availableHeight - cardHeight)

    const calculatedSpacing = availableSpaceForGaps / gapCount

    return Math.max(minSpacing, Math.min(maxSpacing, calculatedSpacing))
}
export const MIN_CARD_SPACING_RATIO = 0.08;

// How far cards in a column may fan out, as a share of the card height. On tall,
// narrow screens (phones held upright) there is spare height, so columns spread
// further and stacked cards are easier to read and tap. Wide screens keep 0.25.
export function maxCardSpacingRatio(tableauHeight: number, cardHeight: number): number {
    if (cardHeight <= 0) {
        return 0.25;
    }
    const heightInCards = tableauHeight / cardHeight;
    return Math.min(0.42, Math.max(0.25, 0.25 + (heightInCards - 4) * 0.04));
}

// Vertical distance between cards in a column with `columnLength` cards. The tableau
// and the drag image of a carried stack both use this, so a stack keeps its spacing.
export function columnCardSpacing(columnLength: number, tableauHeight: number, cardHeight: number): number {
    return calculateCardSpacing(
        columnLength,
        tableauHeight,
        cardHeight,
        cardHeight * MIN_CARD_SPACING_RATIO,
        cardHeight * maxCardSpacingRatio(tableauHeight, cardHeight),
    );
}
