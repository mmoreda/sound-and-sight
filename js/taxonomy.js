// Shared vocabulary for quizzes, taste cards and scoring.

export const VENUE_SIZES = {
  basement: "Basement",
  club: "Club",
  theater: "Theater",
  arena: "Arena",
  festival: "Festival",
};

export const FREQUENCY = {
  rarely: "A few times a year",
  monthly: "About monthly",
  weekly: "Most weeks",
};

export const SIGHT_INTERESTS = {
  "modern-art": "Modern & contemporary art",
  "old-masters": "Old masters",
  photography: "Photography",
  design: "Design & architecture",
  ancient: "Ancient history",
  "local-history": "Local history",
  "natural-history": "Natural history",
  science: "Science & tech",
  quirky: "Odd & quirky",
};

export const SIGHT_PACE = {
  quick: "A quick hour",
  afternoon: "An afternoon",
  day: "All day",
};

export const SIGHT_FAME = {
  landmark: "The famous ones",
  mix: "A mix",
  hidden: "Hidden gems",
};

export const SIGHT_MOOD = {
  quiet: "Quiet rooms",
  hands_on: "Hands-on exhibits",
  either: "Either",
};

export const SIGHT_BUDGET = {
  free: "Free only",
  "free-leaning": "Mostly free",
  any: "Happy to pay",
};

export const label = (map, key) => map[key] ?? key;
