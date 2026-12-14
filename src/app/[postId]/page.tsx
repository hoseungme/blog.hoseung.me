import { getPost } from "@/actions/posts";
import { Page } from "./content/Page";
import { Metadata } from "next";
import { permanentRedirect } from "next/navigation";

interface Props {
  params: Promise<{ postId: string }>;
}

export default async function Post({ params }: Props) {
  try {
    return <Page post={await getPost((await params).postId)} />;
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
