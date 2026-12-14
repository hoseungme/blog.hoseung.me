"use server";

import { Post, PostSummary } from "@/models/post";
import { repository } from "./repository";

export async function getAllPosts() {
  return repository.getAll();
}

export async function getPosts({ limit, offset }: { limit: number; offset: number }): Promise<PostSummary[]> {
  return repository
    .getAll()
    .slice(offset, offset + limit)
    .map((post) => ({
      id: post.id,
      thumbnailURL: post.thumbnailURL,
      title: post.title,
      description: post.description,
      publishedAt: post.publishedAt,
    }));
}

export async function getPost(id: string): Promise<Post> {
  const post = repository.getById(id);
  if (post == null) {
    throw new Error("Post doesn't exist");
  }
  return post;
}
