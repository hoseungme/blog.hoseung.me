"use server";

import { headers } from "next/headers";

export async function getUserTimezone() {
  return (await headers()).get("x-vercel-ip-timezone") ?? "Etc/UTC";
}
