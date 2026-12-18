import { PointerActivationConstraints } from "@dnd-kit/dom"
import { KeyboardSensor, PointerSensor } from "@dnd-kit/react"

// Drag sensors for the card games.
//
// dnd-kit's default for touch is "hold still for 250 ms, then drag", so a normal swipe
// on a phone never picked a card up. Here a finger drag starts as soon as it moves a
// few pixels, like the mouse. A tap without movement stays a tap (tap-to-move).
export const cardDragSensors = [
    PointerSensor.configure({
        activationConstraints(event) {
            if (event.pointerType === "touch") {
                return [new PointerActivationConstraints.Distance({ value: 6 })]
            }
            return [
                new PointerActivationConstraints.Delay({ value: 200, tolerance: 10 }),
                new PointerActivationConstraints.Distance({ value: 5 }),
            ]
        },
    }),
    KeyboardSensor,
]
