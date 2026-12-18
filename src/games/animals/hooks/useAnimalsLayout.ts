import { useLayoutEffect, useRef, useState } from "react"
import { BOARD_SIZE } from "../game"

const MAX_CELL_SIZE = 72

// Size of one board cell so the square 10x10 board fits the space under the header.
function useAnimalsLayout() {
    const areaRef = useRef<HTMLDivElement | null>(null)
    const [cellSize, setCellSize] = useState(0)

    // Measured before the first paint (and on every resize), so the board never
    // shows at a wrong size first.
    useLayoutEffect(() => {
        const area = areaRef.current
        if (!area) {
            return
        }

        const measure = () => {
            const { width, height } = area.getBoundingClientRect()
            const size = Math.floor(Math.min(width, height) / BOARD_SIZE)
            setCellSize(Math.max(0, Math.min(MAX_CELL_SIZE, size)))
        }

        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(area)
        return () => observer.disconnect()
    }, [])

    return { areaRef, cellSize }
}

export default useAnimalsLayout
