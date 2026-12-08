import { defineAstroPaperConfig } from "./src/types/config";

export default defineAstroPaperConfig({
  site: {
    url: "https://astro-paper.awadawael8.workers.dev/",
    title: "Tech & Gadget Guide",
    description:
      "Unabhängige Kaufberatung, verständliche Technik-Erklärungen und praktische Guides für Gaming, Hardware und Gadgets.",
    author: "Tech & Gadget Guide Redaktion",
    profile: "https://github.com/awadawael8-creator",
    ogImage: "default-og.jpg",
    lang: "de",
    timezone: "Europe/Berlin",
    dir: "ltr",
    googleVerification: "CSlQme81CT7GHah2cFhMVhieGoMvH5hW3i9mk477Dl0",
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
  socials: [],
  shareLinks: [
    { name: "whatsapp", url: "https://wa.me/?text=" },
    { name: "facebook", url: "https://www.facebook.com/sharer.php?u=" },
    { name: "x", url: "https://x.com/intent/post?url=" },
    { name: "telegram", url: "https://t.me/share/url?url=" },
    { name: "mail", url: "mailto:?subject=Empfehlung&body=" },
  ],
});
