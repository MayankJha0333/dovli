// A ready-made lesson, so anyone can see the whiteboard tutor work before AI is set up (and so it
// can be shown offline). It is written in the same shape the AI answers in, and goes through the
// same checks and the same drawing code as a real lesson.

import type { LessonPlan, LessonStep } from "./tutorCore";

export const SAMPLE_TOPIC = "How a URL shortener works";

export const SAMPLE_PLAN: LessonPlan = {
  title: "How a URL shortener works",
  steps: [
    { title: "What a short link is", goal: "A short link is a small code that stands for a long web address." },
    { title: "Making a short link", goal: "The service saves the long address under a new, unique code." },
    { title: "Opening a short link", goal: "The service looks the code up and sends the browser on to the long address." },
    { title: "Staying fast when it's busy", goal: "A cache keeps popular codes in memory so most lookups skip the database." },
    { title: "Putting it together", goal: "The whole path from making a link to opening it, and the one idea to remember." },
  ],
};

export const SAMPLE_STEPS: LessonStep[] = [
  {
    say: "A short link is like a coat-check ticket. You hand over a long web address, and you get a tiny code back. Later, anyone who shows that code gets taken to the long address.",
    draw: [
      { type: "note", text: "A long address goes in. A short code comes out." },
      {
        type: "table",
        columns: ["", "Example"],
        rows: [
          ["Long address", "shop.com/shoes/running?colour=blue&size=9"],
          ["Short link", "dov.li/K7m2Qa"],
        ],
      },
      { type: "callout", text: "The code means nothing by itself. It is only a key to look the real address up." },
    ],
  },
  {
    say: "To make a short link, your browser sends the long address to the service. The service invents a code nobody has used yet, saves the pair in its database, and hands the short link back to you.",
    draw: [
      {
        type: "diagram",
        nodes: [
          { id: "you", label: "You", icon: "user" },
          { id: "server", label: "Link service", icon: "server" },
          { id: "db", label: "Links database", icon: "database" },
        ],
        links: [
          { from: "you", to: "server", label: "long address" },
          { from: "server", to: "db", label: "save code" },
        ],
      },
      { type: "bullets", items: ["Make a new code, like K7m2Qa", "Check nobody has that code already", "Save code and long address together", "Send the short link back"] },
    ],
  },
  {
    say: "Opening a short link is a lookup. The service finds the code in its database and tells your browser, go to this other address instead. Your browser then loads the real page by itself.",
    draw: [
      {
        type: "diagram",
        nodes: [
          { id: "b", label: "Browser", icon: "browser" },
          { id: "s", label: "Link service", icon: "server" },
          { id: "d", label: "Links database", icon: "database" },
          { id: "site", label: "Real website", icon: "globe" },
        ],
        links: [
          { from: "b", to: "s", label: "GET /K7m2Qa" },
          { from: "s", to: "d", label: "look up" },
          { from: "s", to: "b", label: "go here" },
          { from: "b", to: "site", label: "follows" },
        ],
      },
      { type: "note", text: "This hand-over is called a redirect: the answer is \"go here instead\"." },
      { type: "callout", text: "Unknown code? The service answers 404, which means not found." },
    ],
  },
  {
    say: "Popular links get opened thousands of times a second. Asking the database every time is slow, so the service keeps recent answers in a cache, which is a small, very fast memory.",
    draw: [
      {
        type: "diagram",
        nodes: [
          { id: "s", label: "Link service", icon: "server" },
          { id: "c", label: "Cache", icon: "cache" },
          { id: "d", label: "Links database", icon: "database" },
        ],
        links: [
          { from: "s", to: "c", label: "1. check first" },
          { from: "c", to: "d", label: "2. only if missing" },
        ],
      },
      {
        type: "table",
        columns: ["Where", "Speed", "Used for"],
        rows: [
          ["Cache", "Very fast", "Popular links"],
          ["Database", "Slower", "Every link, kept safe"],
        ],
      },
    ],
  },
  {
    say: "That's the whole machine. Making a link is one save. Opening a link is one lookup, usually answered from the cache. Everything else is there to keep those two steps fast and safe.",
    draw: [
      {
        type: "diagram",
        nodes: [
          { id: "b", label: "Browser", icon: "browser" },
          { id: "lb", label: "Load balancer", icon: "balancer" },
          { id: "s", label: "Link service", icon: "server" },
          { id: "c", label: "Cache", icon: "cache" },
          { id: "d", label: "Links database", icon: "database" },
        ],
        links: [
          { from: "b", to: "lb" },
          { from: "lb", to: "s" },
          { from: "s", to: "c", label: "fast path" },
          { from: "s", to: "d", label: "on a miss" },
        ],
      },
      { type: "bullets", items: ["Make: save code and address", "Open: look the code up, then redirect", "Cache: answer popular links from memory"] },
      { type: "callout", text: "One save to make it, one lookup to open it." },
    ],
  },
];
