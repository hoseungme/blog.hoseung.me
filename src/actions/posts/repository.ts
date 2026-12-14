import { Post } from "@/models/post";
import { existsSync, readdirSync, readFileSync } from "fs";
import { join } from "path";

interface Repository {
  getAll(): Post[];
  getById(id: string): Post | null;
}

class FileSystemRepository implements Repository {
  public getAll(): Post[] {
    return readdirSync(join(process.cwd(), "posts"))
      .filter((filename) => !filename.startsWith("."))
      .map((filename) => this.getById(filename)!)
      .sort((a, b) => b.publishedAt - a.publishedAt);
  }

  public getById(id: string): Post | null {
    const markdown = readFileSync(join(process.cwd(), "posts", id, "index.md")).toString();
    const { frontmatters, content } = this.parseMarkdown(markdown);

    return {
      id,
      thumbnailURL: this.readThumbnailURL(id),
      title: frontmatters.title,
      description: frontmatters.description,
      content,
      publishedAt: new Date(frontmatters.date).valueOf(),
    };
  }

  private parseMarkdown(markdown: string) {
    const frontmatterRegex = /---\s*([\s\S]*?)\s*---/;
    const frontmatterBlock = frontmatterRegex.exec(markdown)![1];
    const content = markdown.replace(frontmatterRegex, "").trim();

    const frontmatters = Object.fromEntries(
      frontmatterBlock
        .trim()
        .split("\n")
        .map((line) => {
          const [key, ...valueArr] = line.split(": ");
          const value = valueArr
            .join(": ")
            .trim()
            .replace(/^['"](.*)['"]$/, "$1");
          return [key, value];
        }),
    );

    return { frontmatters, content };
  }

  private readThumbnailURL(id: string) {
    const dirPath = join(process.cwd(), "public/images/posts", id);
    if (!existsSync(dirPath)) {
      return null;
    }

    const thumbnailFilename = readdirSync(dirPath).find((filename) => filename.startsWith("thumbnail."));
    if (!thumbnailFilename) {
      return null;
    }

    return `/images/posts/${id}/${thumbnailFilename}`;
  }
}

class InMemoryRepository implements Repository {
  private readonly posts: Post[];
  private readonly postsById: Map<string, Post>;

  constructor(posts: Post[]) {
    this.posts = posts;
    this.postsById = new Map(posts.map((post) => [post.id, post]));
  }

  public getAll(): Post[] {
    return this.posts;
  }

  public getById(id: string): Post | null {
    return this.postsById.get(id) ?? null;
  }
}

export const repository: Repository =
  process.env.NODE_ENV === "production"
    ? new InMemoryRepository(new FileSystemRepository().getAll())
    : new FileSystemRepository();
