import { useLayoutEffect, useRef, useState } from "react"
import { BOARD_SIZE, RACK_SIZE } from "../game"

const MAX_CELL_SIZE = 52
const MAX_RACK_TILE = 64
const RACK_GAP = 6

// Board square size so the 13x13 board fits the space left between the header and the rack,
// and rack tile size so seven tiles fit across the screen. `active` is false while no game is
// shown (only the level picker), and measuring starts once the board area exists.
function useLiterkiLayout(active: boolean) {
    const areaRef = useRef<HTMLDivElement | null>(null)
    const [cellSize, setCellSize] = useState(0)
    const [rackTileSize, setRackTileSize] = useState(48)

    useLayoutEffect(() => {
        const area = areaRef.current
        if (!area) return

        const measure = () => {
            const { width, height } = area.getBoundingClientRect()
            const size = Math.floor(Math.min(width, height) / BOARD_SIZE)
            setCellSize(Math.max(0, Math.min(MAX_CELL_SIZE, size)))
            const rack = Math.floor((width - (RACK_SIZE - 1) * RACK_GAP - 16) / RACK_SIZE)
            setRackTileSize(Math.max(30, Math.min(MAX_RACK_TILE, rack)))
        }

        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(area)
        return () => observer.disconnect()
    }, [active])

    return { areaRef, cellSize, rackTileSize }
}

export default useLiterkiLayout
