import { Metadata } from "next";
import { Page } from "./content/Page";
import { getPosts } from "@/actions/posts";
import { getUserTimezone } from "@/actions/timezone";

export default async function Home() {
  const [posts, userTimezone] = await Promise.all([getPosts({ limit: 10, offset: 0 }), getUserTimezone()]);
  return <Page initialPosts={posts} userTimezone={userTimezone} />;
}

const title = "hoseung.me";
const description = "장호승 기술 블로그";

export const metadata: Metadata = {
  title,
  description,
  openGraph: {
    title,
    description,
  },
  alternates: {
    canonical: "https://blog.hoseung.me",
  },
};
