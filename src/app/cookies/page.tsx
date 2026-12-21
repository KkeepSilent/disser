import { PublicInformation } from "@/components/PublicInformation";
import { cookieSections } from "@/lib/legal-content";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("/cookies", "Политика cookie");

export default function Cookies() {
  return <PublicInformation title={{ ru: "Политика использования cookie", en: "Cookie policy", kk: "Cookie пайдалану саясаты" }} introduction={{ ru: "Назначение cookie, локальных настроек и кэша TradeMind Education, сроки их действия и способы управления.", en: "The purposes, lifetimes and controls for TradeMind Education cookies, local preferences and cache.", kk: "TradeMind Education cookie-лерінің, жергілікті баптауларының және кэшінің мақсаты, әрекет ету мерзімдері мен басқару тәсілдері." }} sections={cookieSections} showContents />;
}
