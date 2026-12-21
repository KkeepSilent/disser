import { PublicInformation } from "@/components/PublicInformation";
import { termsSections } from "@/lib/legal-content";
import { pageMetadata } from "@/lib/site";

export const metadata = pageMetadata("/terms", "Условия использования");

export default function Terms() {
  return <PublicInformation title={{ ru: "Условия использования", en: "Terms of use", kk: "Пайдалану шарттары" }} introduction={{ ru: "Пользовательское соглашение TradeMind Education: учебные возможности, доступ, права и правила работы с проектом.", en: "The TradeMind Education user agreement: educational features, access, rights and rules for using the project.", kk: "TradeMind Education пайдаланушы келісімі: оқу мүмкіндіктері, қолжетімділік, құқықтар және жобамен жұмыс ережелері." }} sections={termsSections} showContents />;
}
