// Smoothly slides cards to their new place whenever the game state moves them.
//
// Every Card remembers where it was last drawn on screen (by card id). When it is
// drawn somewhere else (clicked to a foundation, dropped on another column, drawn
// from the stock...) it is shifted back to the old spot before the browser paints,
// then glides to the new one (the "FLIP" technique). It uses the CSS `translate`
// property, so it never fights the `transform` that centres tableau cards or the
// `rotate` of the invalid-move shake.

import { useLayoutEffect, type RefObject } from "react"

type Point = { left: number; top: number }

const MOVE_DURATION_MS = 260
const MOVE_EASING = "cubic-bezier(0.22, 0.8, 0.3, 1)"

const lastPositions = new Map<string, Point>()
const stopAnimation = new WeakMap<HTMLElement, () => void>()

// Call when a new game is dealt: card ids repeat between games.
export function resetCardPositions() {
    lastPositions.clear()
}

// Call for cards that go back into a pile that is not drawn card by card (e.g. waste -> stock),
// so they fly out of the stock again next time instead of from their old spot.
export function forgetCardPositions(cardIds: string[]) {
    cardIds.forEach((id) => lastPositions.delete(id))
}

// Call at the start of onDragEnd: dropped cards then glide from where they were released
// (to their new place, or back home after an invalid move) instead of jumping.
export function captureDragOverlayPositions() {
    // Only trust the overlay while dnd-kit has it pinned to the pointer; otherwise
    // it is not where the player sees the card, and the slide would start from there.
    const overlay = document.querySelector("[data-dnd-overlay][data-dnd-dragging]")
    if (!overlay) {
        return
    }
    overlay.querySelectorAll<HTMLElement>("[data-overlay-card-id]").forEach((element) => {
        const rect = element.getBoundingClientRect()
        lastPositions.set(element.dataset.overlayCardId!, { left: rect.left, top: rect.top })
    })
}

function readTranslate(element: HTMLElement): { x: number; y: number } {
    const value = getComputedStyle(element).translate
    if (!value || value === "none") {
        return { x: 0, y: 0 }
    }
    const [x = "0", y = "0"] = value.split(" ")
    return { x: parseFloat(x) || 0, y: parseFloat(y) || 0 }
}

function play(element: HTMLElement, dx: number, dy: number, delay: number) {
    stopAnimation.get(element)?.()

    const raisedPosition = getComputedStyle(element).position === "static"

    element.style.transition = "none"
    element.style.translate = `${dx}px ${dy}px`
    // Cards waiting to leave a pile (e.g. a Spider row dealt from the stock) are stacked so
    // the one leaving next is on top: each card comes off the top, not from underneath.
    element.style.zIndex = String(1000 + Math.max(0, 500 - Math.round(delay)))
    // A card in flight must not catch clicks: it starts on top of the stock, so a quick
    // second click on the stock would hit the flying card instead and draw nothing.
    element.style.pointerEvents = "none"
    if (raisedPosition) {
        element.style.position = "relative"
    }
    element.getBoundingClientRect() // commit the start position before the transition starts

    element.style.transition = `translate ${MOVE_DURATION_MS}ms ${MOVE_EASING} ${delay}ms`
    element.style.translate = "0px 0px"

    const finish = () => {
        element.removeEventListener("transitionend", onEnd)
        window.clearTimeout(fallback)
        element.style.transition = ""
        element.style.translate = ""
        element.style.zIndex = ""
        element.style.pointerEvents = ""
        if (raisedPosition) {
            element.style.position = ""
        }
        stopAnimation.delete(element)
    }
    const onEnd = (event: TransitionEvent) => {
        if (event.target === element && event.propertyName === "translate") {
            finish()
        }
    }
    // transitionend does not fire for hidden or removed elements.
    const fallback = window.setTimeout(finish, MOVE_DURATION_MS + delay + 100)
    element.addEventListener("transitionend", onEnd)
    stopAnimation.set(element, finish)
}

type CardMotionOptions = {
    disabled?: boolean
    // Where a card seen for the first time comes from (e.g. the stock).
    enterFrom?: RefObject<HTMLElement | null>
    enterDelay?: number
}

export function useCardMotion(
    elementRef: RefObject<HTMLElement | null>,
    cardId: string,
    { disabled = false, enterFrom, enterDelay = 0 }: CardMotionOptions = {},
) {
    // Runs after every render, before paint, so a moved card never shows at its new spot first.
    useLayoutEffect(() => {
        const element = elementRef.current
        if (!element) {
            return
        }

        const rect = element.getBoundingClientRect()
        const offset = readTranslate(element)
        const isMoving = offset.x !== 0 || offset.y !== 0
        // Where the card belongs now, ignoring any slide in progress.
        const target = { left: rect.left - offset.x, top: rect.top - offset.y }
        const previous = lastPositions.get(cardId)
        lastPositions.set(cardId, target)

        if (disabled) {
            stopAnimation.get(element)?.()
            return
        }

        let from: Point | undefined
        let delay = 0
        if (isMoving) {
            if (previous && Math.abs(previous.left - target.left) < 1 && Math.abs(previous.top - target.top) < 1) {
                return // still heading to the same place: let the slide finish
            }
            from = { left: rect.left, top: rect.top } // re-aim from where it is right now
        } else if (previous) {
            from = previous
        } else if (enterFrom?.current) {
            const origin = enterFrom.current.getBoundingClientRect()
            from = { left: origin.left, top: origin.top }
            delay = enterDelay
        }

        if (!from) {
            return
        }

        const dx = from.left - target.left
        const dy = from.top - target.top
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) {
            return
        }

        play(element, dx, dy, delay)
    })
}
