import { useDraggable } from "@dnd-kit/react";
import type { CSSProperties } from "react";
import { BLANK_IMAGE, letterImage } from "../tiles";

type TileFaceProps = {
    letter: string | null;
    blank: boolean;
};

// The tile picture. A blank tile shows the letter chosen for it on top of the empty tile.
export function TileFace({ letter, blank }: TileFaceProps) {
    if (blank || letter === null) {
        return (
            <span className="literki__tile-face literki__tile-face--blank">
                <img src={BLANK_IMAGE} alt="" draggable={false} />
                {letter && <span className="literki__blank-letter">{letter}</span>}
            </span>
        );
    }
    return (
        <span className="literki__tile-face">
            <img src={letterImage(letter)} alt="" draggable={false} />
        </span>
    );
}

type DraggableTileProps = TileFaceProps & {
    tileId: number;
    className?: string;
    style?: CSSProperties;
    selected?: boolean;
    disabled?: boolean;
    onClick?: () => void;
    label: string;
};

// A tile the player can move: on the rack, or put on the board this turn.
export function DraggableTile({
    tileId, letter, blank, className = "", style, selected = false, disabled = false, onClick, label,
}: DraggableTileProps) {
    const { ref, isDragging } = useDraggable({
        id: `tile-${tileId}`,
        disabled,
        data: { tileId },
    });

    return (
        <button
            ref={ref}
            type="button"
            className={[
                "literki__tile",
                selected && "literki__tile--selected",
                isDragging && "literki__tile--dragging",
                className,
            ].filter(Boolean).join(" ")}
            style={style}
            aria-label={label}
            aria-pressed={selected}
            onClick={onClick}
        >
            <TileFace letter={letter} blank={blank} />
        </button>
    );
}
