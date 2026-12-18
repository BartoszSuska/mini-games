import { useCallback, useRef, type CSSProperties, type RefObject } from "react";
import type { Card as CardType } from "@/games/common/typesUtils";
import { useDraggable } from "@dnd-kit/react";
import FlippableCard from "./FlippableCard";
import useCardDealAnimation, { DEAL_FLIGHT_MS, DEAL_STAGGER_MS } from "../hooks/useCardDealAnimation";
import { useCardMotion } from "../cardMotion";

type CardProps = {
    card: CardType;
    className?: string;
    style?: CSSProperties;
    onClick?: () => void;
    draggable?: boolean;
    invalid?: boolean;

    dealAnimation?: {
        enabled: boolean;
        originRef: RefObject<HTMLDivElement | null>;
        index: number;
        dealId: number;
        layoutKey?: string;
    };

    // Where this card flies in from the first time it appears (e.g. drawn or dealt from the stock).
    enterFrom?: RefObject<HTMLElement | null>;
    enterDelay?: number;
};

function Card({
    card,
    className = "",
    style,
    onClick,
    draggable = true,
    invalid = false,
    dealAnimation,
    enterFrom,
    enterDelay,
}: CardProps) {
    const { ref: draggableRef, isDragging } = useDraggable({
        id: `card-${card.id}`,
        disabled: !card.faceUp || !draggable,
        data: {
            cardId: card.id,
        },
    });

    const elementRef = useRef<HTMLDivElement | null>(null);
    const setElement = useCallback(
        (element: HTMLDivElement | null) => {
            elementRef.current = element;
            draggableRef(element);
        },
        [draggableRef],
    );

    const isDealing = dealAnimation?.enabled ?? false;

    const { cardRef } = useCardDealAnimation({
        enabled: isDealing,
        originRef:
          dealAnimation?.originRef ?? { current: null },
        index:
          dealAnimation?.index ?? 0,
        dealId:
          dealAnimation?.dealId ?? 0,
        layoutKey: dealAnimation?.layoutKey,
    });

    useCardMotion(elementRef, card.id, {
        disabled: isDealing,
        enterFrom,
        enterDelay,
    });

    // While dealing, a face-up card turns over as it lands, not before.
    const revealDelay = isDealing
      ? DEAL_FLIGHT_MS + (dealAnimation?.index ?? 0) * DEAL_STAGGER_MS
      : 0;

    return (
        <div
            ref={setElement}
            data-card-id={card.id}
            className={`solitaire__card ${
                invalid
                    ? "solitaire__card--invalid-move"
                    : ""
            } ${className}`}
            style={style}
            onClick={onClick}
        >
              <div
                  ref={cardRef}
                  style={{
                      width: "100%",
                      height: "100%",
                      opacity: isDragging ? 0 : 1,
                  }}
              >
                <FlippableCard
                  card={card}
                  revealDelay={revealDelay}
                />
            </div>
        </div>
    );
}

export default Card;
