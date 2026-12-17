import { accountResponse } from "@/lib/server/account";
export async function GET() { return accountResponse("achievements"); }
