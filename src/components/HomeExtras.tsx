import { Globe, Vote } from "lucide-react";

import { DiscordLogo } from "@/components/DiscordLogo";
import { DISCORD_URL, VOTE_URL } from "@/lib/site";

/** Clover Games sur le web, dans le menu du compte (la boutique a son entrée dans le menu). */
export const SITE_LINKS = [
  { id: "vote", label: "Voter", hint: "Gratuit, récompenses en jeu", url: VOTE_URL, Icon: Vote },
  { id: "discord", label: "Discord", hint: "Annonces et entraide", url: DISCORD_URL, Icon: DiscordLogo },
  { id: "site", label: "Site", hint: "Classements, wiki", url: "https://clovergames.fr", Icon: Globe },
] as const;

/** Le vote, gratuit et récompensé en jeu, est en or ; Discord garde son bleu. */
export const linkTone = (id: string) => (id === "vote" ? "text-accent" : id === "discord" ? "text-[#8b95f7]" : "text-muted-foreground");
