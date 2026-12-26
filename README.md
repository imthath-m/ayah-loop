# Ayah Loop

Play a list of Quran verses from any surahs, in order, on repeat. Built for memorising while driving.

Two tabs:

- **Quran**: verses recited by a chosen reciter.
- **Hadith**: the first 18 of Imam an-Nawawi's 40 hadith (with narrator and source) and 54 hadith from the HGWC 1st-year muthoon (Aqeedah lessons 1–12, Fiqh 1–13, Quran 1–13, Seerah 1–12), read aloud by an AI voice or by the phone's own Arabic voice. Filter by topic, and set speed, repeats and pause.

## Listen and Read

A switch under the tabs picks how to revise. It applies to both tabs and is remembered on the phone.

- **Listen** is the player described below.
- **Read** is for places where you can't listen. It shows the tab's whole list as one scrolling page of Arabic text, and never plays sound or loads audio.
- Each verse or hadith is its own block. Verses that follow each other in the list, like `74:1-5`, share one block with a green edge, one verse to a line. The verse number after each verse is added by the page and isn't part of the Tanzil text.
- The switch and the subject filter stay at the top while you scroll.
- Both modes share the place. Read opens at the verse or hadith you were on, and Listen continues from the one on screen.
- Verses are edited, and voices, speed and repeats set, in Listen.

## Quran tab

- Enter verses as `2:255`, ranges as `18:1-5`, or global ayah numbers like `231`.
- Filter by subject (Aqeedah, Fiqh, Quran, Seerah) from the HGWC 1st-year muthoon, or play all. An untouched saved list moves to the new default (`OLD_DEFAULTS`).
- Choose a reciter and how many times each ayah plays.
- Verses that follow each other in the list, like `74:1-5`, play in order and then repeat together. With 3 repeats you hear 1 to 5 three times. A single verse repeats on its own.
- The player shows the Arabic text of the current verse, under the buttons. Long verses scroll inside the box. If the text can't load, the reference still shows and the audio keeps playing.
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

## Quran text

- `quran/text/1.json` to `114.json` hold the [Tanzil Project](https://tanzil.net)'s Uthmani text, version 1.1, in the reading of Hafs. It is an unaltered copy, taken from the Quranic Universal Library (QUL). Tanzil allows verbatim copies with credit and a link, and doesn't allow changes, so don't edit these files. Terms: `quran/text/LICENSE.txt`.
- Checked on 26 December 2026: 114 surahs and 6236 verses. The basmala is a verse only in 1:1. The words match a second copy of Tanzil 1.1 and the King Fahd Complex's Madinah mushaf text, version 3.0, in every verse. Only the way some signs are encoded differs.
- Pause marks in 326 verses differ from the Complex's text. Tanwin is drawn in one shape, where the printed mushaf uses two.
- The font is Amiri Quran (SIL Open Font License, `quran/font/OFL.txt`).
