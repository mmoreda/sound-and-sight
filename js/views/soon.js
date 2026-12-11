// Placeholder rooms for sections still being built.

const ROOMS = {
  sound: {
    title: "Sound",
    tone: "sound",
    kicker: "Side A · Live music",
    heading: "Sound",
    lede: "Your diagnostic, your favorite artists, and upcoming shows near you, ranked with the reasons behind each pick.",
    items: [
      "The Sound diagnostic: energy, room size, genres, budget",
      "Favorite artists, with photos and similar artists",
      "Upcoming shows near you, scored against your taste",
    ],
  },
  sight: {
    title: "Sight",
    tone: "sight",
    kicker: "Side B · Museums & galleries",
    heading: "Sight",
    lede: "A picture quiz built from real museum collections, then a list of museums and galleries near you picked to match it.",
    items: [
      "The Sight diagnostic: tap the artworks that stop you",
      "Interests, pace and budget in one taste card",
      "Museums and galleries near you, with reasons",
    ],
  },
  wall: {
    title: "Stub Wall",
    tone: null,
    kicker: "Your history",
    heading: "Stub wall",
    lede: "Every show and exhibit you've been to, pinned up as a ticket stub. Flip one over for your notes; your ratings tune every recommendation.",
    items: [
      "Log a concert or a museum visit in seconds",
      "Rate it, tag it, flip the stub for your notes",
      "Ratings feed back into both sets of picks",
    ],
  },
};

export function soon(key) {
  const room = ROOMS[key];
  return {
    title: room.title,
    render() {
      return `
        <div ${room.tone ? `data-tone="${room.tone}"` : ""}>
          <section class="page-head wrap">
            <p class="kicker">${room.kicker}</p>
            <h1>${room.heading}</h1>
            <p class="page-head__lede">${room.lede}</p>
          </section>
          <section class="wrap soon">
            <ol class="soon__list" aria-label="What's being hung in this room">
              ${room.items.map((item, i) => `<li><span>0${i + 1}</span>${item}</li>`).join("")}
            </ol>
            <article class="stub">
              <div class="stub__main">
                <p class="kicker">Notice</p>
                <h2>Doors open soon</h2>
                <p>This room is still being hung. In the meantime, load the demo profile and look over the taste cards.</p>
                <p><a class="btn btn--small" href="#/profile">Go to profile <span class="arrow" aria-hidden="true">→</span></a></p>
              </div>
              <div class="stub__tear" aria-hidden="true"><span>Admit one</span></div>
            </article>
          </section>
        </div>`;
    },
  };
}

export const notFound = {
  title: "Wrong door",
  render() {
    return `
      <section class="page-head wrap">
        <p class="kicker">404</p>
        <h1>Wrong door</h1>
        <p class="page-head__lede">There's no room here. The show is probably next door.</p>
        <p><a class="btn" href="#/">Back to the lobby <span class="arrow" aria-hidden="true">→</span></a></p>
      </section>`;
  },
};
