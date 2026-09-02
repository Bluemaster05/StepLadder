import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Worker } from 'bullmq';
import { GradingJobData } from './types/GradingJobData';
import { EntityManager, wrap } from '@mikro-orm/postgresql';
import { prepareWorkspace } from './prepareWorkspace';
import { cleanupWorkspace } from './cleanupWorkspace';
import { Submission } from './entities/submission.entity';
import { runContainer } from './dockerRunner';
import * as path from 'path';
import { promises as fs } from 'fs';

@Injectable()
export class GradingWorker implements OnModuleInit, OnModuleDestroy {
    private worker?: Worker<GradingJobData>;

    constructor(
        private readonly entityManager: EntityManager,
    ) { }

    onModuleInit() {
        try {
            this.worker = new Worker<GradingJobData>(
                'grading',
                async (job) => {
                    const { type, content, instructorCodeName, submissionId } = job.data;

                    // Fork the EntityManager for this worker context
                    const em = this.entityManager.fork();

                    const submission = await em.findOne(Submission, { id: submissionId }, { populate: ['solution.step'] });
                    if (!submission) {
                        throw new Error(`Submission with id ${submissionId} not found`);
                    }
                    const totalPoints = submission.solution.step.points;

                    const jobDir = await prepareWorkspace(
                        submissionId,
                        type,
                        content,
                        instructorCodeName,
                        totalPoints
                    );

                    try {
                        const containerResult = await runContainer(jobDir);
                        if (containerResult.exitCode !== 0) {
                            console.error(`Container exited with code ${containerResult.exitCode}`);
                            throw new Error(`Grading container failed with exit code ${containerResult.exitCode}`);
                        }
                        const outJsonPath = path.join(jobDir, 'out', 'out.json');
                        const outJsonContent = await fs.readFile(outJsonPath, 'utf-8');
                        const parsed = JSON.parse(outJsonContent);

                        //Validate grading output
                        if (
                            typeof parsed.score !== 'number' ||
                            parsed.score < 0 ||
                            typeof parsed.feedbackHtml !== 'string'
                        ) {
                            throw new Error('Invalid grading output');
                        }

                        // Cap score at total points if it exceeds
                        const finalScore = Math.min(parsed.score, totalPoints);
                        await this.applyGrade(
                            submissionId,
                            finalScore,
                            parsed.feedbackHtml,
                            em
                        );
                    } catch (err) {
                        await this.applyGrade(
                            submissionId,
                            0,
                            `Error during grading`,
                            em
                        );
                        throw err;
                    } finally {
                        await cleanupWorkspace(jobDir);
                    }
                },
                {
                    connection: {
                        host: 'localhost',
                        port: process.env.REDIS_PORT ? parseInt(process.env.REDIS_PORT) : 6379,
                        maxRetriesPerRequest: null,
                        retryStrategy: (times: number) => Math.min(times * 50, 2000),
                    },
                    concurrency: 1,
                },
            );

            this.worker.on('error', (err) => console.error('Worker error:', err));
            this.worker.on('failed', (job, err) => console.error(`Job ${job?.id} failed:`, err));
            this.worker.on('completed', (job) => console.log(`Job ${job.id} completed`));
        } catch (err) {
            console.error('Failed to initialize GradingWorker:', err);
            throw err;
        }
    }

    async onModuleDestroy() {
        if (this.worker) {
            await this.worker.close();
        }
    }

    async applyGrade(submissionId: number, score: number, feedbackHtml: string, em?: any) {
        const entityManager = em || this.entityManager;
        const submission = await entityManager.findOne(Submission, { id: submissionId });
        if (!submission) {
            throw new Error(`Submission with id ${submissionId} not found`);
        }
        wrap(submission).assign({
            grade: score,
            feedback_html: feedbackHtml,
        });
        await entityManager.flush();
    }
}