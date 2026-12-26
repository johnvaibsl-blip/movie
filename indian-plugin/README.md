# Aviora (VyseTV plugin)

Four sections, in this order: Recently Updated (top 20 newest
uploads), New and Popular Movies, Series and TV Shows, South Indian.
Rows are built from MovieLink BD (movielink.one) homepage and every
category listing page, filtered the way the site filters its own
sections: Recently Updated is the newest uploads across every
category (Bangla included, dubbed titles kept as the site shows
them, with Bangla brought in by its Bengali language tag), New and
Popular Movies is every movie, Series and TV Shows is every series,
and South Indian is Tamil/Telugu/Malayalam/Kannada. Every row is
newest first by upload age, Bangla included. Every title is
strictly matched (exact title + year) against TMDB; poster,
overview, release date and rating come from that match.
No strict match = no poster.
No play/download links; `getStreams` returns `[]`.

## Install

In VyseTV: Settings -> Addons -> paste the raw `manifest.json` URL.
