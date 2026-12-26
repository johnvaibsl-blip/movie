# Aviora (VyseTV plugin)

Five rows, homepage first 20 each and show-more unlimited
(next 20 per page, for as long as the site has titles), in this order: Recently Updated,
Hindi Movie and Series, Bangla Movie and Series, South Indian
Dubbed Movie and Series, Digital Released (20 each).
Recently Updated is the MovieLink website front page exactly:
the cards under its "Recently Updated" heading, in site display
order (pinned first, as the site shows them), first 20 after
season grouping. The shop front page sits behind a Cloudflare
challenge for plugin fetches, so the same front page is read
from its apibymks.com mirrors; that fetch races in parallel and
is never awaited alone, so if it hangs or fails the row falls
back to the newest uploads across every category from
movielink.one listings instead of coming back empty.
The Hindi, Bangla and South Indian Dubbed rows are built from
MovieLink BD (movielink.one) homepage and category listing
pages, filtered by the site's language tags: Hindi is titles
whose first audio-language tag is Hindi (South Indian dubbed and
English-track foreign titles excluded), Bangla is titles whose
first audio-language tag is Bengali/Bangla, South Indian Dubbed is
titles carrying a Tamil/Telugu/Malayalam/Kannada tag. Every row is
newest first by upload age. Seasons of one series are grouped into
one card. Every title is strictly matched (exact
title + year) against TMDB; poster, overview, release date and
rating come from that match. No strict match = no poster.

Digital Released comes from TMDB (MovieLink carries no
digital-release marker): discover movies with release type 4
(Digital) whose digital release falls in the last 30 days,
vote_count >= 20, popularity order, 2 pages of candidates; each
candidate's real digital date is read from
/movie/{id}/release_dates (type 4; US date when past, else the
earliest past type-4 date), titles whose digital date is older
than 45 days drop out, and the row is the 20 newest digital
release dates first, with poster/overview/rating from TMDB.

No play/download links; `getStreams` returns `[]`.

## Install

In VyseTV: Settings -> Addons -> paste the raw `manifest.json` URL.
