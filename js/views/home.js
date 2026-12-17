import { summarize } from "../store.js";
import { esc, stars, formatDate } from "../ui.js";

function nowShowing(profile) {
  const s = summarize(profile);
  const serial = String(s.shows + s.visits + 1).padStart(4, "0");

  if (s.empty) {
    return `
      <article class="stub now-showing" aria-labelledby="now-title">
        <div class="stub__main">
          <p class="kicker now-showing__label">Now showing</p>
          <h2 id="now-title">A blank ticket</h2>
          <p class="now-showing__note">Nothing on file yet. Take a diagnostic to start your profile, or borrow a finished one and look around.</p>
          <button class="btn btn--small" type="button" data-action="load-demo">Load demo profile</button>
        </div>
        <div class="stub__tear" aria-hidden="true">
          <span>Admit one</span><span class="stub__serial">No. ${serial}</span>
        </div>
      </article>`;
  }

  const best = s.bestShow ?? s.bestVisit;
  const bestName = best ? esc(best.artist ?? best.place) : "";
  return `
    <article class="stub now-showing" aria-labelledby="now-title">
      <div class="stub__main">
        <p class="kicker now-showing__label">${profile.meta.isDemo ? "Demo profile" : "Your profile"}</p>
        <h2 id="now-title">On file so far</h2>
        <div class="now-showing__counts">
          <div><strong>${s.shows}</strong><span>Shows</span></div>
          <div><strong>${s.visits}</strong><span>Visits</span></div>
          <div><strong>${s.favorites}</strong><span>Favorites</span></div>
        </div>
        ${best ? `<p class="now-showing__note">Top of the wall: <strong>${bestName}</strong>, ${formatDate(best.date)} <span role="img" aria-label="${best.rating} out of 5 stars">${stars(best.rating)}</span></p>` : ""}
        <a class="btn btn--small" href="#/profile">See your taste cards <span class="arrow" aria-hidden="true">→</span></a>
      </div>
      <div class="stub__tear" aria-hidden="true">
        <span>Admit one</span><span class="stub__serial">No. ${serial}</span>
      </div>
    </article>`;
}

const MARQUEE = [
  "Doors at 8",
  "a free gallery first",
  "Small rooms",
  "loud, but sad",
  "Late hours",
  "the good balcony",
  "All ages",
  "a museum café",
  "Encore",
  "one more room",
];

export default {
  title: "A field guide to your next night out",

  render({ profile }) {
    const marquee = [...MARQUEE, ...MARQUEE].map((w) => `<span>${w}</span>`).join("");
    return `
      <section class="hero wrap" aria-labelledby="hero-title">
        <div class="hero__meta mono">
          <span>No. 001</span>
          <span>Concerts · Museums · Galleries</span>
          <span>Est. 2026</span>
        </div>

        <h1 class="hero__title" id="hero-title">
          <span class="misreg" data-text="Sound">Sound</span>
          <span class="hero__line--2">
            <span class="hero__amp" aria-hidden="true">&amp;</span>
            <span class="visually-hidden">and</span>
            <span class="misreg misreg--sight" data-text="Sight">Sight</span>
          </span>
        </h1>

        <span class="stamp hero__stamp" aria-hidden="true"><span>Picked <strong>for you</strong> not for everyone</span></span>

        <div class="hero__grid">
          <div>
            <p class="hero__lede">A field guide to your next night out. Tell it what moves you and it'll find artists you haven't heard yet, map how they connect, and point you to the rooms and museums worth the trip, <em>and why.</em></p>
            <div class="hero__actions">
              <a class="btn btn--sound" href="#/sound">Start with Sound <span class="arrow" aria-hidden="true">→</span></a>
              <a class="btn btn--sight" href="#/sight">Start with Sight <span class="arrow" aria-hidden="true">→</span></a>
            </div>
          </div>
          ${nowShowing(profile)}
        </div>
      </section>

      <section class="halves" aria-label="The two halves">
        <article class="half half--sound">
          <div class="half__side mono"><span>Side A</span><span>Live music</span></div>
          <h2>Sound <em>for the ones who stay for the encore</em></h2>
          <ul class="half__list">
            <li><span>01</span>A diagnostic: your crate, genres, energy, room size</li>
            <li><span>02</span>If you like one artist, who else to check out, with a 30-second listen</li>
            <li><span>03</span>A mixtape of new finds, and where that sound plays near you</li>
          </ul>
          <a class="btn" href="#/sound">Enter Sound <span class="arrow" aria-hidden="true">→</span></a>
        </article>
        <article class="half half--sight">
          <div class="half__side mono"><span>Side B</span><span>Museums &amp; galleries</span></div>
          <h2>Sight <em>for the ones who read every wall label</em></h2>
          <ul class="half__list">
            <li><span>01</span>A picture quiz: tap the artworks that stop you</li>
            <li><span>02</span>Your interests, pace and price, in one taste card</li>
            <li><span>03</span>Museums and galleries near you, picked for you</li>
          </ul>
          <a class="btn" href="#/sight">Enter Sight <span class="arrow" aria-hidden="true">→</span></a>
        </article>
      </section>

      <div class="marquee" aria-hidden="true"><div class="marquee__track">${marquee}</div></div>

      <section class="section wrap" aria-labelledby="how-title">
        <div class="section-head">
          <h2 id="how-title">How it works</h2>
          <p>No account, no email. Your taste is stored in this browser and nowhere else.</p>
        </div>
        <ol class="steps">
          <li class="step">
            <span class="step__num" aria-hidden="true">01</span>
            <h3>Diagnose</h3>
            <p>Two short quizzes. One asks about volume, venues and genres. The other shows you artworks and asks which ones stop you.</p>
          </li>
          <li class="step">
            <span class="step__num" aria-hidden="true">02</span>
            <h3>Discover</h3>
            <p>Spin your <a href="#/web">Artist Web</a>: everyone you love, strung to who sounds like them. Deal new batches until something sticks.</p>
          </li>
          <li class="step">
            <span class="step__num" aria-hidden="true">03</span>
            <h3>Go</h3>
            <p>Get ranked shows and rooms near you. Each one says why it made the cut, so you can trust it or argue with it.</p>
          </li>
        </ol>
      </section>

      <section class="section wrap night" aria-labelledby="night-title">
        <div>
          <p class="kicker">The double feature</p>
          <h2 id="night-title">Make a <em>night</em> of it</h2>
          <p class="page-head__lede">A gallery before the gig, both picked for you and close together. Sound &amp; Sight pairs a show with a room you'd like nearby.</p>
        </div>
        <ol class="night__plan" aria-label="Example night out">
          <li class="stub">
            <div class="stub__main">
              <p class="night__time">6:00 PM</p>
              <p class="night__what">A free contemporary gallery, 0.4 mi from the venue</p>
              <p class="night__why">Matches modern art · quiet rooms · free</p>
            </div>
            <div class="stub__tear stub__tear--sight" aria-hidden="true"><span>Sight</span></div>
          </li>
          <li class="stub">
            <div class="stub__main">
              <p class="night__time">8:30 PM</p>
              <p class="night__what">A shoegaze band at a 500-cap club</p>
              <p class="night__why">You gave Slowdive 5★ · small room · under budget</p>
            </div>
            <div class="stub__tear stub__tear--sound" aria-hidden="true"><span>Sound</span></div>
          </li>
        </ol>
      </section>`;
  },
};
