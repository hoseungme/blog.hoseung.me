import { getPost } from "@/actions/posts";
import { Page } from "./content/Page";
import { Metadata } from "next";
import { permanentRedirect } from "next/navigation";
import { getUserTimezone } from "@/actions/timezone";

interface Props {
  params: Promise<{ postId: string }>;
}

export default async function Post({ params }: Props) {
  try {
    const [post, timezone] = await Promise.all([getPost((await params).postId), getUserTimezone()]);
    return <Page post={post} userTimezone={timezone} />;
  } catch (error) {
    console.log(error);
    permanentRedirect("/");
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const post = await getPost((await params).postId);

  return {
    title: post.title,
    description: post.description,
    openGraph: {
      title: `${post.title} | blog.hoseung.me`,
      description: post.description,
      images: post.thumbnailURL ? { url: `https://blog.hoseung.me${post.thumbnailURL}` } : undefined,
    },
    alternates: {
      canonical: `https://blog.hoseung.me/${post.id}`,
    },
  };
}
