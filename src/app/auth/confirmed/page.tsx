import { EmailConfirmation } from "@/components/EmailConfirmation";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/auth/confirmed", "Подтверждение email");
export default function Page() { return <EmailConfirmation linkResult />; }
