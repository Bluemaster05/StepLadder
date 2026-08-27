import { Injectable, NotFoundException } from "@nestjs/common";
import { promises as fs } from 'fs'
import path from "path";
import dirExists from "../common/functions/dirExists";

@Injectable()
export class SubmissionStorageService {
    private basePath = path.resolve(__dirname, '../../submissions');

    async createBasePathIfNotExists() {
        if (!await dirExists(this.basePath)) {
            try {
                await fs.mkdir(this.basePath, { recursive: true });
            } catch (err) {
                console.error(`Error creating base path for submissions: ${err}`);
            }
        }
    }

    async saveFile(file: Express.Multer.File, submissionId: number, userId: number): Promise<string> {
        await this.createBasePathIfNotExists();
        const filePath = path.join(this.basePath, `${submissionId}_${userId}_${Date.now()}.zip`);
        await fs.writeFile(filePath, file.buffer);
        const fileName = path.basename(filePath);
        return fileName;
    }

    async getPath(submissionId: number, userId: number): Promise<string> {
        await this.createBasePathIfNotExists();
        const files = await fs.readdir(this.basePath);
        const file = files.find(f => f.startsWith(`${submissionId}_${userId}_`) && f.endsWith('.zip'));
        if (!file) {
            throw new NotFoundException(`File for submission ${submissionId} and user ${userId} not found`);
        }
        return path.join(this.basePath, file);
    }

    async fileExists(submissionId: number, userId: number): Promise<boolean> {
        await this.createBasePathIfNotExists();
        const files = await fs.readdir(this.basePath);
        return files.some(f => f.startsWith(`${submissionId}_${userId}_`) && f.endsWith('.zip'));
    }

    async deleteFile(submissionId: number, userId: number): Promise<void> {
        await this.createBasePathIfNotExists();
        const filePath = await this.getPath(submissionId, userId);
        await fs.unlink(filePath);
    }
}