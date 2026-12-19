// Builds the Literki word list from the sjp.pl dictionary for word games.
//
//   1. Download the latest "sjp-YYYYMMDD.zip" from https://sjp.pl/sl/growy/ and unzip it.
//   2. npm run build-literki-dictionary -- path/to/slowa.txt
//
// Writes public/literki/words/NN.txt: one file per first letter (NN = index in ALPHABET),
// front-coded: every line is one hex digit (letters shared with the previous word) plus the
// rest of the word. The game only downloads the files for the letters a move needs.
//
// The sjp.pl list is available under GPL 2 or CC BY 4.0 (see public/literki/words/README.txt).
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

// Same values as src/games/literki/tiles.ts.
const ALPHABET = "aąbcćdeęfghijklłmnńoóprsśtuwyzźż"
const BOARD_SIZE = 13

const source = process.argv[2]
if (!source) {
    console.error("usage: npm run build-literki-dictionary -- path/to/slowa.txt")
    process.exit(1)
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "literki", "words")
mkdirSync(outDir, { recursive: true })

const allowed = new RegExp(`^[${ALPHABET}]{2,${BOARD_SIZE}}$`)
const byLetter = new Map([...ALPHABET].map((letter) => [letter, []]))
let total = 0
let kept = 0

for (const line of readFileSync(source, "utf8").split("\n")) {
    const word = line.trim().toLowerCase()
    if (!word) continue
    total++
    if (!allowed.test(word)) continue
    byLetter.get(word[0]).push(word)
    kept++
}

let bytes = 0
for (const [letter, words] of byLetter) {
    const sorted = [...new Set(words)].sort()
    const lines = []
    let previous = ""
    for (const word of sorted) {
        let shared = 0
        while (shared < previous.length && shared < word.length && previous[shared] === word[shared]) shared++
        lines.push(shared.toString(16) + word.slice(shared))
        previous = word
    }
    const data = lines.length ? lines.join("\n") + "\n" : ""
    const name = String(ALPHABET.indexOf(letter)).padStart(2, "0") + ".txt"
    writeFileSync(join(outDir, name), data)
    bytes += Buffer.byteLength(data)
}

writeFileSync(join(outDir, "README.txt"), [
    "Word list for Literki, built from the SJP.PL dictionary for word games (https://sjp.pl/sl/growy/).",
    `Source file: ${source.split(/[\\/]/).slice(-1)[0]}, built ${new Date().toISOString().slice(0, 10)}.`,
    "The SJP.PL dictionary is licensed under GPL 2 and Creative Commons Attribution 4.0 International.",
    "Only words of 2 to 13 letters made of Polish game letters are kept; the files are front-coded",
    "(see scripts/build-literki-dictionary.mjs).",
    "",
].join("\n"))

console.log(`kept ${kept} of ${total} words, ${(bytes / 1e6).toFixed(1)} MB in ${outDir}`)
