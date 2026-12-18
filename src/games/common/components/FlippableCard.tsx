import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import type { Card as CardType } from "@/games/common/typesUtils";

type FlippableCardProps = {
    card: CardType;
    style?: CSSProperties;
    // Keep a face-up card showing its back for this long first (used while it is dealt).
    revealDelay?: number;
};

function FlippableCard({
    card,
    style,
    revealDelay = 0,
}: FlippableCardProps) {
    const [delayPassed, setDelayPassed] = useState(revealDelay <= 0);

    useEffect(() => {
        if (revealDelay <= 0) {
            return;
        }

        const timeout = setTimeout(() => {
            setDelayPassed(true);
        }, revealDelay);

        return () => {
            clearTimeout(timeout);
        };
    }, [revealDelay]);

    const revealed = card.faceUp && (revealDelay <= 0 || delayPassed);

    return (
        <div
            className="flippable-card"
            style={style}
        >
            <div
                className={`flippable-card__inner ${
                    revealed
                        ? "flippable-card__inner--face-up"
                        : ""
                }`}
            >
                <img
                    className="flippable-card__face flippable-card__face--back"
                    src="/mini-games/cards/card_back.png"
                    alt=""
                    draggable={false}
                />

                <img
                    className="flippable-card__face flippable-card__face--front"
                    src={card.image}
                    alt={`${card.value} ${card.suit}`}
                    draggable={false}
                />
            </div>
        </div>
    );
}

export default FlippableCard;
