import {
    useLayoutEffect,
    useRef,
    type RefObject,
} from "react";

// Shared with the pages, which end the deal once the last card has landed.
export const DEAL_FLIGHT_MS = 450;
export const DEAL_STAGGER_MS = 55;
const DEAL_EASING = "cubic-bezier(0.22, 0.8, 0.3, 1)";
// Above everything on the board; a full Spider deal is 54 cards.
const DEAL_STACK_BASE = 2000;

export function getDealDuration(cardCount: number): number {
    return DEAL_FLIGHT_MS + Math.max(0, cardCount - 1) * DEAL_STAGGER_MS;
}

type UseCardDealAnimationProps = {
    enabled: boolean;
    originRef: RefObject<HTMLDivElement | null>;
    index: number;
    dealId: number;
    // Changes whenever the board layout changes (card size, column spacing).
    // On the first game the board is still being measured when the deal starts,
    // so the flight is re-aimed once the real layout is known.
    layoutKey?: string;
};

// Flies a card from the stock to its place when a new game is dealt.
function useCardDealAnimation({
    enabled,
    originRef,
    index,
    dealId,
    layoutKey,
}: UseCardDealAnimationProps) {
    const cardRef = useRef<HTMLDivElement | null>(null);

    // A layout effect places the card on the stock before the first paint,
    // so it never flashes at its final spot first.
    useLayoutEffect(() => {
        const card = cardRef.current;
        const origin = originRef.current;

        if (!card) {
            return;
        }

        if (!enabled || !origin) {
            card.style.transform = "";
            card.style.transition = "";
            return;
        }

        card.style.transition = "none";
        card.style.transform = "";

        const originRect = origin.getBoundingClientRect();
        const cardRect = card.getBoundingClientRect();

        const translateX = originRect.left - cardRect.left;
        const translateY = originRect.top - cardRect.top;

        card.style.transform = `translate(${translateX}px, ${translateY}px)`;
        card.getBoundingClientRect(); // commit the start position so the flight is animated

        const delay = index * DEAL_STAGGER_MS;

        card.style.transition =
            `transform ${DEAL_FLIGHT_MS}ms ${DEAL_EASING} ${delay}ms`;
        card.style.transform = "";

        // While waiting on the stock, the next card to leave sits on top of the pile,
        // so each card is dealt off the top instead of sliding out from underneath.
        // Once it lands it drops back to the normal order of its column.
        const outer = card.parentElement;
        if (!outer) {
            return;
        }
        outer.style.zIndex = String(DEAL_STACK_BASE - index);
        // Cards waiting on (or flying from) the stock let clicks through to the stock.
        outer.style.pointerEvents = "none";
        const landed = window.setTimeout(() => {
            outer.style.zIndex = "";
            outer.style.pointerEvents = "";
        }, delay + DEAL_FLIGHT_MS);

        return () => {
            window.clearTimeout(landed);
            outer.style.zIndex = "";
            outer.style.pointerEvents = "";
        };
    }, [
        enabled,
        originRef,
        index,
        dealId,
        layoutKey,
    ]);

    return {
        cardRef,
    };
}

export default useCardDealAnimation;
