# LoL Glossary

Official **English / Korean / Traditional Chinese** names for League of Legends champions, items, summoner spells, and runes.

**Demo:** [https://mintedgreen.github.io/lol-glossary/](https://mintedgreen.github.io/lol-glossary/)

Data comes from [Riot Data Dragon](https://developer.riotgames.com/docs/lol). The site is static HTML/CSS/JS, so it can run locally or on GitHub Pages.

## Features

- Search in English, Korean, or Traditional Chinese, including champion titles, ability names, and rune paths. Spaces and punctuation don't matter: `khazix` finds Kha'Zix
- Browse champions, items (by tier), summoner spells, and runes, as a list or as icons
- Open an entry for its abilities or description, and click any name to copy it
- Shareable URLs such as `?q=vayne` or `?cat=item&t=legendary`
- Works on phones and follows the system's light or dark theme

Only Summoner's Rift content is included. Items that Data Dragon mislabels as Summoner's Rift (Arena and ARAM items) are filtered out in `generate_lol_glossary.py`.

## Generate data

From this folder:

```bash
python generate_lol_glossary.py
```

This fetches the latest Data Dragon patch and writes:


| Output                  | Purpose                             |
| ----------------------- | ----------------------------------- |
| `data/`                 | CSV lookup tables and metadata      |
| `docs/data/glossary.js` | Embedded data loaded by the website |


A GitHub Action runs this weekly and commits straight to `main` when the patch data changes, which republishes the site. You can also trigger it from **Actions → Update glossary → Run workflow**.