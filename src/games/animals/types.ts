export type AnimalKind =
    | "giraffe"
    | "monkey"
    | "panda"
    | "parrot"
    | "penguin"
    | "rabbit"
    | "snake"
    | "hippo"
    | "pig"

// Length of a game in minutes.
export type AnimalsDuration = 5 | 10 | 15

// One ball on the board. `id` stays the same while the ball moves, so it can be animated.
export type Ball = {
    id: number
    kind: AnimalKind
}

// board[row][column], row 0 is the top. Empty cells are null.
export type Board = (Ball | null)[][]

export type Position = {
    row: number
    column: number
}

export type AnimalsGameState = {
    board: Board
    duration: AnimalsDuration
    // One point for every ball destroyed, chain reactions included.
    score: number
    // Id for the next ball that drops in, so every ball keeps a unique id.
    nextId: number
}
