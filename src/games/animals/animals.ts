import type { AnimalKind } from "./types"

export const ANIMAL_IMAGES: Record<AnimalKind, string> = {
    giraffe: "/mini-games/animals/giraffe.png",
    monkey: "/mini-games/animals/monkey.png",
    panda: "/mini-games/animals/panda.png",
    parrot: "/mini-games/animals/parrot.png",
    penguin: "/mini-games/animals/penguin.png",
    rabbit: "/mini-games/animals/rabbit.png",
    snake: "/mini-games/animals/snake.png",
    hippo: "/mini-games/animals/slice08_08.png",
    pig: "/mini-games/animals/slice09_09.png",
}

// Every game uses all 9 animals. (slice10_10.png, the elephant, is not used.)
export const ALL_ANIMALS = Object.keys(ANIMAL_IMAGES) as AnimalKind[]
