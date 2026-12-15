// The picture quiz. Each tile is a real object from the Art Institute of
// Chicago, chosen so that tapping it says something about what you'd enjoy
// seeing in person. `interests` keys come from taxonomy.js SIGHT_INTERESTS.
// All twelve are public domain, so a backup copy of each image ships in
// assets/quiz/ (with data/quiz-artworks.json) in case the museum's servers
// refuse a visitor's browser.

export const QUIZ_ARTWORKS = [
  { id: 8991, interests: ["modern-art"], hint: "Pure color and motion" },
  { id: 109819, interests: ["modern-art", "design"], hint: "A grid, tipped on its corner" },
  { id: 27992, interests: ["old-masters"], hint: "Ten thousand tiny dots" },
  { id: 95998, interests: ["old-masters"], hint: "A face lit from the side" },
  { id: 66303, interests: ["photography", "local-history"], hint: "Steam, rails and a city" },
  { id: 24645, interests: ["design", "old-masters"], hint: "The most famous wave" },
  { id: 192781, interests: ["design"], hint: "Light through colored glass" },
  { id: 43768, interests: ["quirky", "design"], hint: "A whole room, tiny" },
  { id: 64339, interests: ["ancient"], hint: "Three thousand years old" },
  { id: 116363, interests: ["local-history", "ancient"], hint: "Head-to-toe steel" },
  { id: 104328, interests: ["natural-history"], hint: "Drawn from life" },
  { id: 90589, interests: ["science"], hint: "A pocket computer for the stars" },
];
