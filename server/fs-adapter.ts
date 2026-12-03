import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rmdir, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export interface FsAdapter {
  exists(filePath: string): Promise<boolean>;
  isDirectory(dirPath: string): Promise<boolean>;
  listSubdirectories(dirPath: string): Promise<string[]>;
  readText(filePath: string): Promise<string | null>;
  writeText(filePath: string, content: string): Promise<void>;
  removeFile(filePath: string): Promise<void>;
  removeDirIfEmpty(dirPath: string): Promise<void>;
  sha256(content: string): string;
}

export function createNodeFsAdapter(): FsAdapter {
  return {
    async exists(filePath: string): Promise<boolean> {
      try {
        await stat(filePath);
        return true;
      } catch {
        return false;
      }
    },

    async isDirectory(dirPath: string): Promise<boolean> {
      try {
        const s = await stat(dirPath);
        return s.isDirectory();
      } catch {
        return false;
      }
    },

    async listSubdirectories(dirPath: string): Promise<string[]> {
      try {
        const entries = await readdir(dirPath, { withFileTypes: true });
        return entries
          .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
          .map((e) => join(dirPath, e.name));
      } catch {
        return [];
      }
    },

    async readText(filePath: string): Promise<string | null> {
      try {
        return await readFile(filePath, 'utf8');
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === 'ENOENT') return null;
        throw err;
      }
    },

    async writeText(filePath: string, content: string): Promise<void> {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, content, 'utf8');
    },

    async removeFile(filePath: string): Promise<void> {
      try {
        await unlink(filePath);
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code;
        if (code === 'ENOENT') return;
        throw err;
      }
    },

    async removeDirIfEmpty(dirPath: string): Promise<void> {
      try {
        const entries = await readdir(dirPath);
        if (entries.length === 0) {
          await rmdir(dirPath);
        }
      } catch {
        // Ignore if directory does not exist or cannot be removed
      }
    },

    sha256(content: string): string {
      return createHash('sha256').update(content, 'utf8').digest('hex');
    },
  };
}
