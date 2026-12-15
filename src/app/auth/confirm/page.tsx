import { EmailConfirmation } from "@/components/EmailConfirmation";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/auth/confirm", "Подтверждение email");
export default function Page() { return <EmailConfirmation />; }
