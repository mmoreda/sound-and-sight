# Sound & Sight

A field guide to your next night out. Sound & Sight learns your taste in music,
museums and galleries, then finds artists you haven't heard yet, maps how they
connect, and points you to the venues and museums near you worth the trip. It
explains every pick.

- **Sound:** a diagnostic (favorite artists, genres, energy, room size), then
  "who to hear next": for each artist you love, the ones you haven't heard
  who sound like them (traced through related artists, with a 30-second
  preview of each), plus the rooms near you where that sound plays. Every
  pick lists the reasons it made the cut.
- **New batch:** Sound's artists and mixtape, and Sight's museums, can each deal a
  fresh batch you haven't seen yet. Sound's batches come from a reserve of
  100+ related artists that loads in the background.
- **Songs to try:** a 16-song mixtape from the artists who sound like your
  crate. It plays straight through, and each song says why it's on the tape.
- **Your Lineup:** one page set like a festival poster. Your favorites
  headline, artists who sound like them are the undercard, the rooms near you
  that fit are the stages, and each stage comes with a museum for the
  afternoon before doors. Every act has a preview and a tour-dates link.
- **Make a night of it:** on any venue, pair the show with a museum or gallery
  within walking distance, picked with your Sight taste card. This is where
  the two halves meet.
- **Sight:** a picture quiz built from real museum collections, then museums and
  galleries near you that match it.
- **Artist Web:** a force-directed map of every artist you know (in color),
  strung to the ones who sound like them (grey until you add them). Bridges,
  undiscovered artists close to two or more of yours, get a red ring. Drag to
  untangle, tap to listen, and add an artist to watch the web grow.
- **Stub Wall** (linked from Profile): every show and visit pinned up as a ticket stub. Your ratings
  feed back into both sets of recommendations.

There's no account. Your profile is stored in your browser's `localStorage` and
can be exported or imported as JSON. **Load demo profile** fills in a complete
St. Louis profile so you can see every feature at once.

## Built with

Plain HTML, CSS and JavaScript modules. No build step.

No API keys are needed anywhere.

- [Deezer API](https://developers.deezer.com/api): artist search, related artists, photos, album genres and 30-second previews (via JSONP, since Deezer sends no CORS headers)
- [iTunes Search API](https://performance-partners.apple.com/search-api): backup previews
- [Wikidata](https://www.wikidata.org/) and [OpenStreetMap Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API): music venues, museums and galleries
- [Art Institute of Chicago API](https://api.artic.edu/docs/): the artworks in the Sight picture quiz. Public-domain backup copies ship in `assets/quiz/`.
- [Wikipedia REST API](https://en.wikipedia.org/api/rest_v1/): the "wall label" summary for each place
- [Nominatim](https://nominatim.org/): city search and reverse geocoding

## Project layout

```
css/   tokens, base, components, layout, then one file per page or feature
js/
  app.js        router
  store.js      profile in localStorage
  api/          one module per external API, plus a shared fetch helper
  sight/        Sight quiz artworks, place classification, scoring
  sound/        genres, recommendation scoring, venue sizing, preview player
  components/   reusable UI (location picker, artist search, stub form)
  views/        one module per page
```

## Running locally

JavaScript modules need a server; opening `index.html` directly won't work.

```
python -m http.server 5510
```

Then open http://localhost:5510.
