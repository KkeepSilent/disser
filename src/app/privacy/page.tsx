import { PublicInformation } from "@/components/PublicInformation";
import { privacySections } from "@/lib/legal-content";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("/privacy", "Политика конфиденциальности");

export default function Privacy() {
  return <PublicInformation title={{ ru: "Политика конфиденциальности", en: "Privacy policy" }} introduction={{ ru: "Какие сведения использует TradeMind Education, для чего они нужны и как обратиться по поводу своих данных.", en: "What information TradeMind Education uses, why it is needed and how to make a request about your information." }} sections={privacySections} showContents />;
}
