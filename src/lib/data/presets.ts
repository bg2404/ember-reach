import type { PresetScenario } from "@/lib/types";

export const DEMO_PRESETS: PresetScenario[] = [
  {
    id: "deep-work-mission",
    title: "Solo Deep Work",
    chipLabel: "Deep work",
    subtitle: "15-min walk · Mission Dolores",
    query:
      "Quiet coffee shops or workspaces with reliable Wi-Fi, power outlets, natural sunlight, and comfortable seating for 3 hours of laptop work.",
    customThemes: ["Outlets & Wi-Fi", "Sunlit", "Laptop Friendly"],
    origins: [
      {
        id: "A",
        label: "Mission Dolores",
        lat: 37.7596,
        lng: -122.4269,
        mode: "pedestrian",
        minutes: 15,
        reverse: false,
      },
    ],
    includeVision: true,
  },
  {
    id: "three-person-meetup",
    title: "3-Person Fair Meetup",
    chipLabel: "3-person meetup",
    subtitle: "18-min bike overlap · Mission × North Beach × Haight",
    query:
      "Cozy dinner, wine bar, or cocktail spot with a heated patio or warm intimate lighting and low enough noise to actually catch up.",
    customThemes: ["Heated Patio", "Easy Conversation", "Great Wine"],
    origins: [
      {
        id: "A",
        label: "Mission (16th & Valencia)",
        lat: 37.7651,
        lng: -122.4219,
        mode: "bicycle",
        minutes: 18,
        reverse: false,
      },
      {
        id: "B",
        label: "North Beach",
        lat: 37.7995,
        lng: -122.4091,
        mode: "bicycle",
        minutes: 18,
        reverse: false,
      },
      {
        id: "C",
        label: "Lower Haight",
        lat: 37.772,
        lng: -122.4312,
        mode: "bicycle",
        minutes: 18,
        reverse: false,
      },
    ],
    includeVision: true,
  },
  {
    id: "team-lunch-soma",
    title: "Inbound Team Hangout",
    chipLabel: "Team lunch",
    subtitle: "12-min walk (Inbound) · SoMa",
    query:
      "Lively lunch or after-work spot with large tables for a group of 6, great food, and outdoor seating.",
    customThemes: ["Large Tables", "Outdoor Seating", "Fast Service"],
    origins: [
      {
        id: "A",
        label: "SoMa (2nd & Howard)",
        lat: 37.7867,
        lng: -122.3982,
        mode: "pedestrian",
        minutes: 12,
        reverse: true,
      },
    ],
    includeVision: true,
  },
  {
    id: "hayes-castro-brunch",
    title: "Sunday Patio Brunch",
    chipLabel: "Patio brunch",
    subtitle: "15-min walk overlap · Hayes Valley × Duboce",
    query:
      "Sunny weekend bakery or cafe with standout pastries, outdoor parklet or garden seating, and dog-friendly vibe.",
    customThemes: ["Dog Friendly", "Standout Pastries", "Sunny Patio"],
    origins: [
      {
        id: "A",
        label: "Hayes Valley",
        lat: 37.7764,
        lng: -122.4242,
        mode: "pedestrian",
        minutes: 15,
        reverse: false,
      },
      {
        id: "B",
        label: "Duboce Park",
        lat: 37.7694,
        lng: -122.4337,
        mode: "pedestrian",
        minutes: 15,
        reverse: false,
      },
    ],
    includeVision: true,
  },
];
