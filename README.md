# Ayah Loop

Play a list of Quran verses from any surahs, in order, on repeat. Built for memorising while driving.

Two tabs:

- **Quran**: verses recited by a chosen reciter.
- **Hadith**: the first 18 of Imam an-Nawawi's 40 hadith (with narrator and source) and 54 hadith from the HGWC 1st-year muthoon (Aqeedah lessons 1–12, Fiqh 1–13, Quran 1–13, Seerah 1–12), read aloud by the phone's own Arabic text-to-speech voice. Filter by topic, set speed, repeats and pause, and optionally pause at punctuation or read without tashkeel.

## Quran tab

- Enter verses as `2:255`, ranges as `18:1-5`, or global ayah numbers like `231`.
- Filter by subject (Aqeedah, Fiqh, Quran, Seerah) from the HGWC 1st-year muthoon, or play all. An untouched saved list moves to the new default (`OLD_DEFAULTS`).
- Choose a reciter and how many times each ayah plays.
- English and Tamil interface.
- Audio streams per ayah from [everyayah.com](https://everyayah.com).

## Hadith tab

- Uses the browser's Web Speech API, so no audio files or server are needed.
- Needs an Arabic voice on the device (iPhone: Spoken Content → Voices → Arabic; Android: Google text-to-speech → Arabic).
- Speech stops when the screen locks, so the page keeps the screen awake while playing.
- Each hadith shows its grading and who gave it. Where scholars differ, both views are listed. Notes mark where the book's wording or number differs from the source. Neither is read aloud.

### AI-generated voice (optional)

- The phone's own voice is the default. A recorded AI voice appears in the Voice list only when its files exist in `audio/hadith/`.
- Recordings are labelled AI-generated in the app, in English and Tamil. An AI voice can misread a word, so someone who knows the text should check a recording before anyone memorises from it.
- Speed, repeats, pauses, next, previous and pause work. The two punctuation and tashkeel options do not apply to recordings.
- A hadith with no recording, or one whose text has changed since it was recorded, uses the phone's voice.

#### Making recordings

1. Add a repository secret named `OPENAI_API_KEY` or `GEMINI_API_KEY` (Settings → Secrets and variables → Actions). Never put a key in a file here: this repository and the app are public.
2. Open Actions → Record hadith → Run workflow. Start with `samples` (3 hadith) and the default provider, Gemini. For `all`, name one voice.
3. The workflow keeps a copy under Artifacts on its run page, then adds the MP3s to the newest `main`. It skips files that already exist. For another try, use Run workflow, not Re-run jobs: a re-run repeats the old version. To redo one, delete its MP3 and run it again.

Each run spends API credit. It starts only by hand, and only people with write access can start it. The script is `scripts/record-hadith.mjs`.

#### Checking the words

- Long hadith are recorded in short pieces, because voices add words in long text.
- A Gemini model listens to each piece and writes what it hears. The script compares that with the hadith, ignoring tashkeel and spelling variants.
- A piece with an added, dropped or changed word is recorded again, up to 3 takes. A hadith that still fails is not published, and the run summary lists it.
- A one-letter difference in a longer word is published and listed for a person to check.
- This is a filter, not proof. It cannot hear vowel mistakes reliably, and it can miss others.
- It needs `GEMINI_API_KEY`, whichever voice you use. The first OpenAI samples were made before this check, and the app marks them as not checked.
- HTTP 402 from Gemini means the prepay balance in Google AI Studio is empty. It is separate from Google Cloud billing.

OpenAI's speech models used here shut down on January 6, 2027. Files already made keep working.
