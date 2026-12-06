# Copy

Words people read: buttons, labels, empty states, errors, docs.

- syokspace and tharabyte lowercase, always.
- Plain words: "Write a note", "Take me somewhere", "Start flying". No space-opera
  jargon, no exclamation marks, no emoji.
- No em dashes anywhere (code comments included); use a middle dot (·) between
  facts on one line, or a new sentence.
- Places by name and distance ("Near Vega · 25 ly from the Sun"), never coordinates.
- Never a count of people ("4 travellers around"): say it in words ("Others
  flying nearby"). Counts of things (stars, characters) are fine.
- Talk to the person as "you"; others by name; guests as "a guest".
- Errors say what happened and what to do, with numbers: "That photo is 14.2 MB.
  Photos can be up to 10 MB."
- Strings live in `src/lib/i18n/messages.ts`, one place, so they can be
  reviewed and later translated. `copy.test.ts` checks the rules above.
