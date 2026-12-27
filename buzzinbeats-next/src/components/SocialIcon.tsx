import type { IconType } from "react-icons";
import {
  FaYoutube, FaInstagram, FaFacebook, FaTiktok, FaXTwitter, FaLinkedin,
  FaSpotify, FaSoundcloud, FaWhatsapp, FaTelegram, FaSnapchat, FaPinterest,
  FaTwitch, FaDiscord, FaReddit, FaGithub, FaMedium, FaBehance, FaDribbble, FaPatreon,
} from "react-icons/fa6";
import { SiKofi, SiThreads, SiSubstack } from "react-icons/si";

const logos: Record<string, IconType> = {
  youtube: FaYoutube, instagram: FaInstagram, facebook: FaFacebook,
  tiktok: FaTiktok, twitter: FaXTwitter, linkedin: FaLinkedin,
  spotify: FaSpotify, soundcloud: FaSoundcloud, whatsapp: FaWhatsapp,
  telegram: FaTelegram, snapchat: FaSnapchat, pinterest: FaPinterest,
  twitch: FaTwitch, discord: FaDiscord, threads: SiThreads, reddit: FaReddit,
  github: FaGithub, medium: FaMedium, behance: FaBehance, dribbble: FaDribbble,
  substack: SiSubstack, patreon: FaPatreon, "ko-fi": SiKofi,
};

export default function SocialIcon({ platform, fallback }: { platform?: string; fallback: string }) {
  const Logo = platform && Object.hasOwn(logos, platform) && logos[platform];
  return Logo ? <Logo aria-hidden="true" /> : <>{fallback}</>;
}
