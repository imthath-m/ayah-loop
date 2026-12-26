# Ayah Loop

Play a list of Quran verses from any surahs, in order, on repeat. Built for memorising while driving.

Two tabs:

- **Quran**: verses recited by a chosen reciter.
- **Hadith**: the first 18 of Imam an-Nawawi's 40 hadith (with narrator and source) and 54 hadith from the HGWC 1st-year muthoon (Aqeedah lessons 1–12, Fiqh 1–13, Quran 1–13, Seerah 1–12), read aloud by an AI voice or by the phone's own Arabic voice. Filter by topic, and set speed, repeats and pause.

## Quran tab

- Enter verses as `2:255`, ranges as `18:1-5`, or global ayah numbers like `231`.
- Filter by subject (Aqeedah, Fiqh, Quran, Seerah) from the HGWC 1st-year muthoon, or play all. An untouched saved list moves to the new default (`OLD_DEFAULTS`).
- Choose a reciter and how many times each ayah plays.
- Verses that follow each other in the list, like `74:1-5`, play in order and then repeat together. With 3 repeats you hear 1 to 5 three times. A single verse repeats on its own.
- English and Tamil interface.
- Audio streams per ayah from [everyayah.com](https://everyayah.com).

## Hadith tab

- **AI voice** is the default. The recordings are AI-generated, not a person. They can misread a word, so ask someone who knows the text to check a recording before you memorise from it.
- **On device** uses the phone's own Arabic voice through the browser's Web Speech API (iPhone: Spoken Content → Voices → Arabic; Android: Google text-to-speech → Arabic). It can also pause at punctuation or read without tashkeel. It stops when the screen locks, so the page keeps the screen awake.
- A hadith with no recording uses the on-device voice.
- Each hadith shows its grading and who gave it. Where scholars differ, both views are listed. Notes mark where the book's wording or number differs from the source. Neither is read aloud.
- The grading links to the hadith's page, in a new tab. The link is sunnah.com, unless another site is named in brackets.
- Where the hadith text doesn't name its narrator, a line above the Arabic names the Companion. It isn't part of the text to memorise and isn't read aloud. Seerah 4 is mursal, so its line names a later narrator and has no رضي الله عنه.
- For a new hadith in `index.html`, set `src` to the page's address, and `narr` to the narrator line if `ar` doesn't name one. Neither is part of the recording check, so changing them never remakes a recording.
