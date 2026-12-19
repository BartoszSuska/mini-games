// Builds the computer players' vocabulary for Literki: common Polish words, most common first.
//
//   npm run build-literki-ai-words -- path/to/pl_50k.txt path/to/slowa.txt
//
// pl_50k.txt: the 50,000 most frequent Polish words from film subtitles, from
//   https://github.com/hermitdave/FrequencyWords (content/2018/pl/pl_50k.txt, CC BY-SA 4.0).
// slowa.txt: the sjp.pl list of words allowed in games (https://sjp.pl/sl/growy/).
//
// Keeps words that sjp.pl allows and that look like real words in a game: no interjections
// such as "ooo" or "hmm", nothing with three equal letters in a row. Writes
// public/literki/ai-words.txt, one word per line in frequency order; each level uses the
// first N lines (see src/games/literki/ai.ts).
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const ALPHABET = "aąbcćdeęfghijklłmnńoóprsśtuwyzźż"
const BOARD_SIZE = 13

const [frequencyFile, sjpFile] = process.argv.slice(2)
if (!frequencyFile || !sjpFile) {
    console.error("usage: npm run build-literki-ai-words -- path/to/pl_50k.txt path/to/slowa.txt")
    process.exit(1)
}

// Sounds and fillers people type in subtitles, which no one would lay down in a word game.
const INTERJECTIONS = new Set(`
    a aa aaa ach aha aj ała ale bach bam bla blah brr bum buu ech eh ehe ej ejże ekhm em
    eee ee fiu ha haha hahaha hah he hehe heh hej hm hmm hop hu hura ihi iii o oh oho oj
    ojej ojejku ok okej oo ooo uch uf uff uh uhm um ups wow yy yyy ech mhm aha och lol hehe
`.split(/\s+/).filter(Boolean))

// Swear words, slurs and sex words from film subtitles: the computer never plays them.
// (You still can: sjp.pl allows them, and the dictionary check is the same for you.)
const OFFENSIVE = /kurw|chuj|huj|pierd|jeb|pizd|kutas|ciot|pedał|pedal|cwel|dziwk|sukinsyn|gówn|fiut|cyck|cycek|seks|^cip|^dup(?!l)|^sra|^szmat|^suk[aię]?$|^dziad[ay]?$/

const allowed = new Set(
    readFileSync(sjpFile, "utf8").split("\n").map((line) => line.trim().toLowerCase()).filter(Boolean),
)
const shape = new RegExp(`^[${ALPHABET}]{2,${BOARD_SIZE}}$`)

// Two-letter words only from the most frequent ones ("to", "na", "co"…), not "ew" or "ud".
const TWO_LETTER_MAX_RANK = 300

const words = []
const seen = new Set()
// Common subtitle misspellings without Polish letters that sjp.pl happens to allow.
const MISSPELLINGS = new Set(["sie", "cie", "juz", "tez", "wiec", "musze", "zle"])
for (const line of readFileSync(frequencyFile, "utf8").split("\n")) {
    const word = line.trim().split(/\s+/)[0]?.toLowerCase()
    if (!word || seen.has(word)) continue
    seen.add(word)
    if (!shape.test(word) || !allowed.has(word)) continue
    if (INTERJECTIONS.has(word)) continue
    if (/(.)\1\1/.test(word)) continue          // "ooo", "brrr"
    if (new Set(word).size === 1) continue      // "aa", "oo"
    if (word.length === 2 && words.length >= TWO_LETTER_MAX_RANK) continue
    if (MISSPELLINGS.has(word)) continue
    if (OFFENSIVE.test(word)) continue
    words.push(word)
}

const out = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "literki", "ai-words.txt")
writeFileSync(out, words.join("\n") + "\n")
console.log(`kept ${words.length} of ${seen.size} frequent words -> ${out}`)
