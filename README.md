# Sound & Sight

A field guide to your next night out. Sound & Sight learns your taste in live
music, museums and galleries. It then recommends shows and rooms near you and
explains each pick.

- **Sound:** a diagnostic quiz, favorite artists, a log of shows you've been to,
  and upcoming concerts ranked against your taste.
- **Sight:** a picture quiz built from real museum collections, then museums and
  galleries near you that match it.
- **Stub Wall:** every show and visit pinned up as a ticket stub. Your ratings
  feed back into both sets of recommendations.

There's no account. Your profile is stored in your browser's `localStorage` and
can be exported or imported as JSON. **Load demo profile** fills in a complete
St. Louis profile so you can see every feature at once.

## Built with

Plain HTML, CSS and JavaScript modules. No build step.

- [Ticketmaster Discovery API](https://developer.ticketmaster.com/): upcoming events
- [Last.fm API](https://www.last.fm/api): artist tags, images, similar artists
- [OpenStreetMap Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) and [Wikidata](https://www.wikidata.org/): museums and galleries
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
  components/   reusable UI (location picker)
  views/        one module per page
```

## Running locally

JavaScript modules need a server; opening `index.html` directly won't work.

```
python -m http.server 5510
```

Then open http://localhost:5510.

Put your API keys in `js/config.js`.
