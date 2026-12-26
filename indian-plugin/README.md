# Aviora (VyseTV plugin)

Exactly 5 cards on VyseTV Home: Indian Movies, Indian Series, Bangla,
Hollywood Movies, Hollywood Series. No separate OTT row — Indian OTT
releases are combined into the Indian cards, foreign OTT into the
Hollywood cards, and Bangladeshi OTT into the Bangla card.
Title + listing date from MovieLink BD (movielink.one) homepage and
category listing pages. Every title is strictly matched (exact title +
year) against TMDB/IMDb; poster, overview, genres, runtime, release
date and rating come from that match. No strict match = no poster.
No play/download links; `getStreams` returns `[]`.

## Install

In VyseTV: Settings -> Addons -> paste the raw `manifest.json` URL.
