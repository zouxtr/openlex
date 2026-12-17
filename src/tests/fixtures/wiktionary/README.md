# Wiktionary test fixtures

These files are compact, real `action=parse` API responses captured on 2026-12-17 from the English Wiktionary for parser tests. They are not bundled into the application and are not used as dictionary content at runtime.

- Source: English Wiktionary API (`https://en.wiktionary.org/w/api.php`)
- Licence: CC BY-SA 4.0, as noted in `capture-manifest.json`
- `parse-gehen.json`: German verb with senses, examples, pronunciation, relations and a conjugation table
- `parse-geht.json`: German form-of entry on a multi-language page
- `parse-house-english-section.json`: English `house` entry trimmed to its English section, including inline translation tables
- `parse-house-translations.json`: `house/translations` subpage with gloss-grouped translation tables
- `parse-buch-german-section.json`: German `Buch` noun entry trimmed to its German section, including gender markup
- `parse-kon-bulgarian-section.json`: Bulgarian `кон` entry trimmed to its Bulgarian section, including word/transliteration breaks in its declension table

Runtime data is fetched live and attributed per entry.
