# Translating RepLens

RepLens ships in English and German. Adding another language takes one JSON file and two lines of code. Texts you have not translated yet appear in English, so a partial translation already works.

## 1. Copy the English catalog

Every language is one file in `shared/locales/`, named after its two-letter code ([ISO 639-1](https://en.wikipedia.org/wiki/List_of_ISO_639_language_codes)). Start from English:

```bash
cp shared/locales/en.json shared/locales/fr.json
```

## 2. Set the language name and the CSV format

At the top of the file, `_meta` describes the language:

```json
"_meta": { "name": "Français", "csv": { "separator": ";", "decimal": "," } }
```

- `name` is the language's own name. It appears in "Settings → Account → Language".
- `csv.separator` and `csv.decimal` set how "All sets as CSV" writes numbers. Omit the entire CSV object to use English defaults or supply both marks. The separator can be a comma, semicolon or tab and must differ from the decimal mark (period or comma).

## 3. Translate the texts

Translate the values, never the keys. Keep these intact:

- **Placeholders** in curly braces, such as `{count}`, `{name}` or `{time}`. They may move within the sentence, but their names stay the same, and every placeholder of the English text must appear in yours.
- **Plurals.** A text that depends on a number is an object with one entry per plural category:

  ```json
  "sets": { "one": "{count} set", "other": "{count} sets" }
  ```

  Use the categories your language needs: `zero`, `one`, `two`, `few`, `many`, `other` (see the [Unicode plural rules](https://www.unicode.org/cldr/charts/latest/supplemental/language_plural_rules.html)). `other` is always required.

Write whole sentences in a natural order for your language. RepLens never builds sentences from fragments, so you do not need to keep the English word order.

You may delete keys you have not translated yet. RepLens shows them in English.

## 4. Register the language

In `shared/i18n.js`, import the file and add it to `catalogs`:

```js
import fr from './locales/fr.json' with { type: 'json' }

export const catalogs = { en, de, fr }
```

## 5. Check the catalog

```bash
npm run i18n:check
```

The check reports:

- `error` lines must be fixed: a key that does not exist in English, placeholders that differ from English, a plural without `other`, or a missing `_meta.name`.
- `missing fr: …` lists the texts that will appear in English. That is allowed for a new language.
- `unused` lists English keys the check cannot find in the code. Most are built at run time, such as `training.status.run`; this line is for information only and is no reason to change your file.

`npm test` runs the same check.

## 6. Try it

```bash
npm install
npm run build
npm start
```

Open `http://localhost:4318`, sign in with the setup code from the terminal and choose your language under "Settings → Account → Language". For live changes while you edit, run `npm run dev` next to `npm start`.

A browser set to your language picks it before sign-in, too.

## 7. Screenshots (optional)

Only complete languages get screenshots. Once your catalog has no missing keys, add its code to `COMPLETE` in `scripts/i18n-check.js` and run:

```bash
npm run screenshots
```

Training shows an illustrated squat from a simulated camera behind the real overlay. The images land in `docs/screenshots/<code>/`.

## 8. Open a pull request

Open a pull request with your catalog and the two lines in `shared/i18n.js`. Mention whether the translation is complete and anything you were unsure about. Thank you!
