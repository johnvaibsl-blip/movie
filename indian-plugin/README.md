# Aviora (VyseTV plugin)

Four sections, in this order: Recently Updated (top 20 newest
uploads), New and Popular Movies, Series and TV Shows, South Indian.
Rows come first from the real MovieLink front-page sections
(movielinkbd.shop home page rails, card order as the site shows
it; Recently Updated carries 20). If that front page cannot be
fetched from the device network, rows fall back to title + listing
date from MovieLink BD (movielink.one) homepage and category
listing pages, ordered by the site's upload order. Every title is strictly matched
(exact title + year) against TMDB/IMDb; poster, overview, genres,
runtime, release date and rating come from that match.
No strict match = no poster.
No play/download links; `getStreams` returns `[]`.

## Install

In VyseTV: Settings -> Addons -> paste the raw `manifest.json` URL.
