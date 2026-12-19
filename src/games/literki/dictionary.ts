import { ALPHABET } from "./tiles";

// Word list from the sjp.pl dictionary for word games, split into one file per first letter
// (built by scripts/build-literki-dictionary.mjs). Files are downloaded when a word needs them.

const loaded = new Map<string, Promise<string>>();

// "\nword\nword\n…" for every word starting with `letter`.
function loadLetter(letter: string): Promise<string> {
    let promise = loaded.get(letter);
    if (!promise) {
        const index = ALPHABET.indexOf(letter);
        const file = `${import.meta.env.BASE_URL}literki/words/${String(index).padStart(2, "0")}.txt`;
        promise = fetch(file)
            .then((response) => {
                if (!response.ok) throw new Error(`${file}: ${response.status}`);
                return response.text();
            })
            .then(decode);
        // A failed download can be tried again later.
        promise.catch(() => loaded.delete(letter));
        loaded.set(letter, promise);
    }
    return promise;
}

// Each line: one hex digit = letters shared with the previous word, then the rest of the word.
function decode(text: string): string {
    const words: string[] = [""];
    let previous = "";
    for (const line of text.split("\n")) {
        if (!line) continue;
        const word = previous.slice(0, parseInt(line[0], 16)) + line.slice(1);
        words.push(word);
        previous = word;
    }
    words.push("");
    return words.join("\n");
}

// Which of the words are allowed. Rejects if the word list can't be downloaded.
export async function checkWords(words: string[]): Promise<Map<string, boolean>> {
    const result = new Map<string, boolean>();
    await Promise.all(words.map(async (word) => {
        const lower = word.toLowerCase();
        if (!ALPHABET.includes(lower[0])) {
            result.set(word, false);
            return;
        }
        const list = await loadLetter(lower[0]);
        result.set(word, list.includes(`\n${lower}\n`));
    }));
    return result;
}

// Starts downloading the files for these letters ahead of time.
export function preloadLetters(letters: string[]) {
    for (const letter of new Set(letters.map((l) => l.toLowerCase()))) {
        if (ALPHABET.includes(letter)) void loadLetter(letter).catch(() => {});
    }
}
