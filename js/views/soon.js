// Fallback for unknown routes.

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
