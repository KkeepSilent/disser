import { ContactDetails } from "@/components/ContactDetails";
import { pageMetadata } from "@/lib/site";
export const metadata = pageMetadata("/contact", "Обратная связь");
export default function Contact() { return <ContactDetails />; }
