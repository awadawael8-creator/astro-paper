import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    // Replace with the final deployed domain before launch.
    url: "https://example.com/",
    title: "Tech & Gadget Guide",
    description: "Unabhängige Ratgeber und verständliche Kaufhilfen rund um Technik, Gaming und Gadgets.",
    author: "Tech & Gadget Guide Redaktion",
    profile: "https://github.com/awadawael8-creator",
    ogImage: "default-og.jpg",
    lang: "de",
    timezone: "Europe/Berlin",
    dir: "ltr",
  },
  posts: {
    perPage: 6,
    perIndex: 6,
  },
  features: {
    lightAndDarkMode: true,
    dynamicOgImage: true,
    showArchives: true,
    showBackButton: true,
    editPost: {
      enabled: true,
      url: "https://github.com/awadawael8-creator/astro-paper/edit/main/",
    },
    search: "pagefind",
    toc: true,
  },
  socials: [
    { name: "github", url: "https://github.com/awadawael8-creator/astro-paper" },
  ],
  shareLinks: [
    { name: "whatsapp", url: "https://wa.me/?text=" },
    { name: "facebook", url: "https://www.facebook.com/sharer.php?u=" },
    { name: "x", url: "https://x.com/intent/post?url=" },
    { name: "telegram", url: "https://t.me/share/url?url=" },
    { name: "mail", url: "mailto:?subject=Empfehlung&body=" },
  ],
});
