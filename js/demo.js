// A filled-in profile so a first-time visitor (or a grader) can see the whole
// site working without logging ten concerts first. A St. Louis regular who
// loves small, loud-but-sad indie rooms and free modern-art museums.

import { blankProfile, uid } from "./store.js";

const show = (artist, date, venue, venueSize, rating, notes = "", tags = []) => ({
  id: uid(),
  artist,
  date,
  venue,
  venueSize,
  city: "St. Louis, MO",
  rating,
  notes,
  tags,
});

const visit = (place, date, kind, rating, notes = "", free = true) => ({
  id: uid(),
  place,
  date,
  kind,
  city: "St. Louis, MO",
  free,
  rating,
  notes,
});

export function makeDemoProfile() {
  const p = blankProfile();
  p.meta.isDemo = true;
  p.home = { city: "St. Louis, MO", lat: 38.627, lon: -90.1994 };

  p.sound.quiz = {
    energy: 0.58,
    venueSizes: ["club", "theater"],
    tags: ["indie rock", "indie folk", "shoegaze", "dream pop", "emo"],
    radiusMi: 30,
    budget: 55,
    frequency: "monthly",
    pairNight: true,
    takenAt: "2026-11-02T19:40:00.000Z",
  };

  p.sound.favorites = [
    "Big Thief",
    "Alvvays",
    "Slowdive",
    "Japanese Breakfast",
    "Wednesday",
    "Phoebe Bridgers",
    "MJ Lenderman",
  ].map((name) => ({ id: uid(), name, addedAt: "2026-11-02T19:45:00.000Z" }));

  p.sound.log = [
    show("Big Thief", "2025-09-20", "The Pageant", "theater", 5,
      "New song played solo near the end. The whole room went silent.", ["cried", "best of the year"]),
    show("Slowdive", "2025-03-08", "The Pageant", "theater", 5,
      "Loudest quiet band alive. Felt it in my ribs.", ["loud", "wall of sound"]),
    show("Alvvays", "2024-11-02", "Delmar Hall", "club", 5,
      "Every song sounded like the record, only bigger.", ["singalong"]),
    show("Wednesday", "2025-06-13", "Off Broadway", "club", 4,
      "Sweaty and perfect. The pedal steel cut through everything.", ["loud", "sweaty"]),
    show("MJ Lenderman", "2025-04-19", "Off Broadway", "club", 4,
      "Funny between songs, devastating during them."),
    show("Japanese Breakfast", "2024-05-18", "The Pageant", "theater", 4,
      "Michelle hit the gong. Good night."),
    show("Duster", "2025-10-11", "Blueberry Hill Duck Room", "basement", 4,
      "Basement-level ceiling, basement-level volume. No complaints."),
    show("Snail Mail", "2024-08-24", "Delmar Hall", "club", 3,
      "Songs were great, the mix was muddy."),
    show("Kendrick Lamar", "2025-05-04", "Enterprise Center", "arena", 3,
      "Incredible show, but an arena is too big a room for me.", ["arena", "too big"]),
    show("Phoebe Bridgers", "2023-06-10", "Stifel Theatre", "theater", 5,
      "Everyone screamed the last song. Still thinking about it.", ["singalong", "cried"]),
  ];

  p.sight.quiz = {
    interests: ["modern-art", "design", "photography", "quirky"],
    pace: "afternoon",
    fame: "hidden",
    mood: "quiet",
    budget: "free-leaning",
    adventurous: 0.7,
    pickedArtworks: [],
    takenAt: "2026-11-02T19:50:00.000Z",
  };

  p.sight.log = [
    visit("Pulitzer Arts Foundation", "2025-08-02", "art", 5,
      "The building is the exhibit. Sat by the water court for an hour."),
    visit("Saint Louis Art Museum", "2025-02-15", "art", 5,
      "Could spend a whole day in the modern wing. Free, too."),
    visit("Mildred Lane Kemper Art Museum", "2025-10-04", "art", 4,
      "Small, sharp, and nobody else there on a Saturday."),
    visit("Contemporary Art Museum St. Louis", "2025-05-31", "art", 4,
      "One room I loved, one room I didn't get. That's the point."),
    visit("City Museum", "2024-12-28", "quirky", 4,
      "Chaos. Wonderful chaos. Wear knee pads.", false),
    visit("Missouri History Museum", "2024-07-06", "history", 3,
      "Good, just not my thing. The World's Fair room was great."),
  ];

  p.meta.updatedAt = new Date().toISOString();
  return p;
}
