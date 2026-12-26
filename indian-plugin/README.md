# Aviora (VyseTV plugin)

Five rows, in this order: Recently Updated (top 20 newest uploads),
Hindi Movie and Series, Bangla Movie and Series, South Indian
Dubbed Movie and Series, OTT Movie and Series.
Rows are built from MovieLink BD (movielink.one) homepage and
category listing pages, filtered by the site's language tags:
Recently Updated is the newest uploads across every category
(English, Hindi, Bangla and South Indian all mixed exactly as
the website shows them, dubbed titles kept as the site shows them), Hindi is titles
whose first audio-language tag is Hindi (South Indian dubbed and
English-track foreign titles excluded), Bangla is titles whose
first audio-language tag is Bengali/Bangla, South Indian Dubbed is
titles carrying a Tamil/Telugu/Malayalam/Kannada tag, and OTT is
the site's web-series/OTT listing. Every row is newest first by
upload age. Every title is strictly matched (exact title + year)
against TMDB; poster, overview, release date and rating come from
that match. No strict match = no poster.
No play/download links; `getStreams` returns `[]`.

## Install

In VyseTV: Settings -> Addons -> paste the raw `manifest.json` URL.
