// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ok } from '@/test/api';
import { formatMinutes } from './stepTiming';
import { StepSubmissionArea } from './StepSubmissionArea';
import type { StepDisplayItem, StepSubmissionState } from './types';

const submission: StepSubmissionState = {
  feedbacks: {},
  gradingTimelines: {},
  gradingClockOffsetMs: 0,
  richTextSubmissions: {},
  plainTextSubmissions: { 1: 'an answer' },
  codeFiles: {},
  submittingStepId: null,
  onRichTextChange: vi.fn(),
  onPlainTextChange: vi.fn(),
  onFileSelect: vi.fn(),
  onSubmitRichText: vi.fn(),
  onSubmitPlainText: vi.fn(),
  onSubmitFile: vi.fn(),
};

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const show = (fields: object, props: object = {}) =>
  render(
    <StepSubmissionArea
      {...props}
      step={
        ok<StepDisplayItem>({
          id: 1,
          order: 1,
          points: 10,
          max_attempts: 3,
          isComplete: false,
          submissionType: { type: 'PlainText' },
          gradingType: { type: 'AUTOGRADE' },
          resubmitCooldownMinutes: 45,
          gradingDelayMinutes: 90,
          ...fields,
        }).data
      }
      submission={submission}
    />
  );

/** A step whose one attempt failed to grade, so the answer box is open again. */
const submittedAgo = (minutes: number, cooldownEndsAt: string | null) => ({
  submissionStatus: 'IN_PROGRESS',
  cooldownEndsAt,
  attempts: [
    {
      id: 9,
      attemptNumber: 1,
      status: 'SUBMITTED_FOR_REVIEW',
      gradingStatus: 'ERROR',
      submittedAt: minutesFromNow(-minutes),
    },
  ],
});

const submitButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Submit step' });

afterEach(cleanup);

describe('StepSubmissionArea with a cooldown and a grading delay', () => {
  it('shows both before the first submission, without blocking it', () => {
    show({});
    expect(screen.getByText(/45 minutes/)).toBeTruthy();
    expect(screen.getByText(/1 hour 30 minutes/)).toBeTruthy();
    expect(submitButton().disabled).toBe(false);
  });

  it('leaves out the cooldown when there is no attempt after this one', () => {
    show({ max_attempts: 1 });
    expect(screen.queryByText(/45 minutes/)).toBeNull();
    expect(screen.getByText(/1 hour 30 minutes/)).toBeTruthy();
  });

  it('leaves out the delay on a step graded by hand', () => {
    show({ gradingType: { type: 'CHECKOFF' } });
    expect(screen.queryByText(/1 hour 30 minutes/)).toBeNull();
  });

  it('counts down and holds back submitting during the cooldown', () => {
    show(submittedAgo(5, minutesFromNow(40)));
    expect(screen.getByText(/(40m 00|39m 59)s/)).toBeTruthy();
    expect(submitButton().disabled).toBe(true);
  });

  it('opens again once the cooldown has passed or was reset', () => {
    show(submittedAgo(5, null));
    expect(submitButton().disabled).toBe(false);
  });

  it('leaves both out for teachers and TAs, who are not held to them', () => {
    show({}, { skipsWaits: true });
    expect(screen.queryByText(/45 minutes/)).toBeNull();
    expect(screen.queryByText(/1 hour 30 minutes/)).toBeNull();
  });

  it('says a submission is on hold, and that it used no attempt', () => {
    show({
      max_attempts: 2,
      submissionStatus: 'SUBMITTED_FOR_REVIEW',
      attempts: [
        {
          id: 9,
          attemptNumber: 1,
          status: 'SUBMITTED_FOR_REVIEW',
          gradingStatus: 'QUEUED',
          isOnHold: true,
          submittedAt: minutesFromNow(-3),
          gradingQueuedAt: minutesFromNow(-3),
        },
      ],
    });
    expect(screen.getAllByText('Grading on hold').length).toBeGreaterThan(0);
    expect(screen.getByText(/No attempt has been used/)).toBeTruthy();
    expect(screen.queryByText('Queued for grading')).toBeNull();
  });

  it('says when a delayed submission will be graded', () => {
    show({
      submissionStatus: 'SUBMITTED_FOR_REVIEW',
      attempts: [
        {
          id: 9,
          attemptNumber: 1,
          status: 'SUBMITTED_FOR_REVIEW',
          gradingStatus: 'QUEUED',
          isOnHold: false,
          submittedAt: minutesFromNow(0),
          gradingQueuedAt: minutesFromNow(90),
        },
      ],
    });
    expect(screen.getByText(/1h (30|29)m/)).toBeTruthy();
    expect(screen.queryByText('Queued for grading')).toBeNull();
  });
});

describe('formatMinutes', () => {
  it('uses the largest units that fit', () => {
    expect([1, 45, 60, 90, 1440, 10080].map(formatMinutes)).toEqual([
      '1 minute',
      '45 minutes',
      '1 hour',
      '1 hour 30 minutes',
      '1 day',
      '7 days',
    ]);
  });
});
