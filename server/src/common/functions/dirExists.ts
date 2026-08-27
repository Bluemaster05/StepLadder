import { promises as fs } from "fs";

export default async function dirExists(path: string): Promise<boolean> {
  try {
    const expected = await fs.access(path)
    return (await fs.stat(path)).isDirectory();
    
  } catch (err) {
    return false;
  }
}
